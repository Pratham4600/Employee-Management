const express = require('express');
const Joi = require('joi');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');
const { encryptField } = require('../utils/crypto');
const { callPyBinary } = require('../utils/pyClient');
const { getPublicBaseUrl } = require('../utils/url');

const router = express.Router();
router.use(authenticate);

function resolveAsset(db, idOrCode) {
  const baseSql = `
    SELECT a.*, c.name AS category_name, c.icon AS category_icon,
           e.emp_code AS holder_emp_code, e.display_name AS holder_name, e.status AS holder_status,
           d.name AS holder_department, l.name AS location_name
    FROM assets a
    JOIN asset_categories c ON c.id = a.category_id
    LEFT JOIN employees e ON e.id = a.current_employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN locations l ON l.id = a.location_id
  `;
  if (/^\d+$/.test(String(idOrCode))) {
    return db.prepare(`${baseSql} WHERE a.id = ? AND a.deleted_at IS NULL`).get(Number(idOrCode));
  }
  return db.prepare(`${baseSql} WHERE UPPER(a.asset_code) = UPPER(?) AND a.deleted_at IS NULL`).get(String(idOrCode));
}

// Natural-language & structured asset search
router.get('/', (req, res) => {
  const db = getDb();
  const {
    search = '',
    category_id,
    status,
    condition,
    warranty_expiring,
    refresh_candidates,
    employee_id,
    page = 1,
    limit = 25,
  } = req.query;

  const where = ['a.deleted_at IS NULL'];
  const params = [];

  if (search) {
    const qLower = search.toLowerCase();
    if (qLower.includes('older than 3') || qLower.includes('refresh')) {
      where.push("a.category_id = 1 AND date(a.purchase_date) <= date('now', '-3 years')");
    } else if (qLower.includes('less than 16 gb') || qLower.includes('8 gb')) {
      where.push("a.config LIKE '%8 GB%'");
    } else {
      const like = `%${search}%`;
      where.push('(a.asset_code LIKE ? OR a.brand LIKE ? OR a.model LIKE ? OR a.serial_number LIKE ? OR a.config LIKE ? OR e.display_name LIKE ? OR e.emp_code LIKE ?)');
      params.push(like, like, like, like, like, like, like);
    }
  }
  if (category_id) { where.push('a.category_id = ?'); params.push(Number(category_id)); }
  if (status) { where.push('a.status = ?'); params.push(status); }
  if (condition) { where.push('a.condition = ?'); params.push(condition); }
  if (employee_id) { where.push('a.current_employee_id = ?'); params.push(Number(employee_id)); }
  if (warranty_expiring === '1') {
    where.push("a.warranty_end IS NOT NULL AND date(a.warranty_end) BETWEEN date('now') AND date('now', '+60 days')");
  }
  if (refresh_candidates === '1') {
    where.push("a.category_id = 1 AND date(a.purchase_date) <= date('now', '-3 years')");
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(limit) || 25));
  const offset = (pageNum - 1) * pageSize;

  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM assets a LEFT JOIN employees e ON e.id = a.current_employee_id ${whereSql}`).get(...params).cnt;
  const rows = db.prepare(`
    SELECT a.*, c.name AS category_name, c.icon AS category_icon,
           e.emp_code AS holder_emp_code, e.display_name AS holder_name, e.status AS holder_status,
           (SELECT aa.issued_at FROM asset_assignments aa WHERE aa.asset_id = a.id AND aa.returned_at IS NULL ORDER BY aa.id DESC LIMIT 1) AS current_issued_at
    FROM assets a
    JOIN asset_categories c ON c.id = a.category_id
    LEFT JOIN employees e ON e.id = a.current_employee_id
    ${whereSql}
    ORDER BY a.id ASC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return ok(res, rows, 'Assets fetched', 200, { page: pageNum, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) });
});

router.get('/summary', (req, res) => {
  const db = getDb();
  const counts = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'Assigned' THEN 1 ELSE 0 END) AS assigned,
      SUM(CASE WHEN status = 'In Stock' THEN 1 ELSE 0 END) AS in_stock,
      SUM(CASE WHEN status = 'Under Repair' THEN 1 ELSE 0 END) AS under_repair,
      SUM(CASE WHEN status IN ('Lost','Retired') THEN 1 ELSE 0 END) AS retired_lost,
      SUM(CASE WHEN warranty_end IS NOT NULL AND date(warranty_end) BETWEEN date('now') AND date('now', '+60 days') THEN 1 ELSE 0 END) AS warranties_expiring_60,
      SUM(CASE WHEN warranty_end IS NOT NULL AND date(warranty_end) < date('now') THEN 1 ELSE 0 END) AS warranties_expired,
      SUM(CASE WHEN category_id = 1 AND date(purchase_date) <= date('now', '-3 years') THEN 1 ELSE 0 END) AS laptops_refresh_due
    FROM assets WHERE deleted_at IS NULL
  `).get();

  const byCategory = db.prepare(`
    SELECT c.id, c.name, c.icon, COUNT(a.id) AS count
    FROM asset_categories c LEFT JOIN assets a ON a.category_id = c.id AND a.deleted_at IS NULL
    GROUP BY c.id ORDER BY count DESC
  `).all();

  const unreturnedExEmployees = db.prepare(`
    SELECT a.id, a.asset_code, a.brand, a.model, a.serial_number,
           e.id AS emp_id, e.emp_code, e.display_name, e.status AS emp_status, e.last_working_day
    FROM assets a JOIN employees e ON e.id = a.current_employee_id
    WHERE a.status = 'Assigned' AND e.status IN ('Resigned','Terminated') AND a.deleted_at IS NULL
  `).all();

  const repairCost = db.prepare('SELECT COALESCE(SUM(cost_paise), 0) AS total_paise FROM asset_maintenance').get().total_paise;
  return ok(res, { counts, byCategory, unreturnedExEmployees, totalRepairCostInr: Math.round(repairCost / 100) });
});

router.post('/', requireRole('super_admin', 'it_admin'), (req, res) => {
  const schema = Joi.object({
    category_id: Joi.number().integer().required(),
    brand: Joi.string().required(),
    model: Joi.string().required(),
    serial_number: Joi.string().required(),
    purchase_date: Joi.string().isoDate().required(),
    purchase_price_inr: Joi.number().min(0).default(0),
    vendor: Joi.string().allow('', null),
    warranty_end: Joi.string().allow('', null),
    condition: Joi.string().valid('New', 'Good', 'Fair', 'Damaged').default('New'),
    location_id: Joi.number().integer().default(1),
    config: Joi.alternatives(Joi.object(), Joi.string()).default({}),
    notes: Joi.string().allow('', null),
  });
  const { error, value } = schema.validate(req.body);
  if (error) return fail(res, error.details[0].message, 400);

  const db = getDb();
  const dup = db.prepare('SELECT id FROM assets WHERE serial_number = ?').get(value.serial_number);
  if (dup) return fail(res, 'Serial number already exists', 409);

  const cat = db.prepare('SELECT prefix FROM asset_categories WHERE id = ?').get(value.category_id);
  const prefix = cat?.prefix || 'AST';
  const maxId = db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM assets').get().m;
  const assetCode = `${prefix}-${String(maxId + 101).padStart(5, '0')}`;
  const cfgStr = typeof value.config === 'string' ? value.config : JSON.stringify(value.config);

  const r = db.prepare(`
    INSERT INTO assets (asset_code, category_id, brand, model, serial_number, asset_tag, purchase_date, purchase_price_paise, vendor, warranty_start, warranty_end, condition, status, location_id, config, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'In Stock', ?, ?, ?)
  `).run(
    assetCode, value.category_id, value.brand, value.model, value.serial_number,
    `TN-${assetCode}`, value.purchase_date, Math.round(value.purchase_price_inr * 100),
    value.vendor || null, value.purchase_date, value.warranty_end || null,
    value.condition, value.location_id, cfgStr, value.notes || null
  );

  logAudit({ user: req.user, action: 'CREATE', entityType: 'asset', entityId: r.lastInsertRowid, newValues: { assetCode, brand: value.brand, model: value.model }, ip: req.ip });
  return ok(res, resolveAsset(db, r.lastInsertRowid), 'Asset added to inventory', 201);
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);
  const fields = db.prepare('SELECT * FROM asset_category_fields WHERE category_id = ?').all(asset.category_id);
  const history = db.prepare(`
    SELECT aa.*, e.emp_code, e.display_name, e.department_id, ib.display_name AS issued_by_name, rb.display_name AS received_by_name
    FROM asset_assignments aa
    JOIN employees e ON e.id = aa.employee_id
    LEFT JOIN employees ib ON ib.id = aa.issued_by
    LEFT JOIN employees rb ON rb.id = aa.received_by
    WHERE aa.asset_id = ?
    ORDER BY aa.issued_at DESC, aa.id DESC
  `).all(asset.id);
  const maintenance = db.prepare('SELECT * FROM asset_maintenance WHERE asset_id = ? ORDER BY sent_date DESC').all(asset.id);
  const tickets = db.prepare(`
    SELECT t.*, e.display_name AS reporter_name FROM asset_tickets t
    LEFT JOIN employees e ON e.id = t.reported_by WHERE t.asset_id = ? ORDER BY t.id DESC
  `).all(asset.id);
  const locations = db.prepare('SELECT id, name, city FROM locations ORDER BY id ASC').all();
  return ok(res, { asset, categoryFields: fields, history, maintenance, tickets, locations });
});

router.put('/:id', requireRole('super_admin', 'it_admin'), (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);

  const {
    brand, model, serial_number, asset_tag, vendor, invoice_number,
    purchase_date, purchase_price_inr, warranty_start, warranty_end,
    condition, status, location_id, notes, config,
    assignment_purpose, issue_condition, assignment_notes,
  } = req.body || {};

  if (serial_number && serial_number !== asset.serial_number) {
    const dup = db.prepare('SELECT id FROM assets WHERE serial_number = ? AND id != ?').get(serial_number, asset.id);
    if (dup) return fail(res, 'Serial number already exists on another asset', 409);
  }

  const cfgStr = config !== undefined ? (typeof config === 'string' ? config : JSON.stringify(config)) : asset.config;
  const pricePaise = purchase_price_inr !== undefined && purchase_price_inr !== ''
    ? Math.round(Number(purchase_price_inr) * 100)
    : asset.purchase_price_paise;
  const locId = location_id !== undefined && location_id !== '' ? Number(location_id) : asset.location_id;

  db.transaction(() => {
    db.prepare(`
      UPDATE assets
      SET brand = ?, model = ?, serial_number = ?, asset_tag = ?, vendor = ?, invoice_number = ?,
          purchase_date = ?, purchase_price_paise = ?, warranty_start = ?, warranty_end = ?,
          condition = ?, status = ?, location_id = ?, notes = ?, config = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      brand ?? asset.brand,
      model ?? asset.model,
      serial_number ?? asset.serial_number,
      asset_tag ?? asset.asset_tag,
      vendor !== undefined ? (vendor || null) : asset.vendor,
      invoice_number !== undefined ? (invoice_number || null) : asset.invoice_number,
      purchase_date || asset.purchase_date,
      pricePaise,
      warranty_start !== undefined ? (warranty_start || null) : asset.warranty_start,
      warranty_end !== undefined ? (warranty_end || null) : asset.warranty_end,
      condition ?? asset.condition,
      status ?? asset.status,
      locId,
      notes !== undefined ? (notes || null) : asset.notes,
      cfgStr,
      asset.id
    );

    if (assignment_purpose !== undefined || issue_condition !== undefined || assignment_notes !== undefined) {
      db.prepare(`
        UPDATE asset_assignments
        SET purpose = COALESCE(?, purpose),
            issue_condition = COALESCE(?, issue_condition),
            notes = COALESCE(?, notes)
        WHERE asset_id = ? AND returned_at IS NULL
      `).run(assignment_purpose ?? null, issue_condition ?? null, assignment_notes ?? null, asset.id);
    }
  })();

  logAudit({ user: req.user, action: 'UPDATE', entityType: 'asset', entityId: asset.id, newValues: { brand, model, status, condition }, ip: req.ip });
  return ok(res, resolveAsset(db, asset.id), 'Asset details updated');
});

router.delete('/:id', requireRole('super_admin', 'it_admin'), (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);
  if (asset.status === 'Assigned') return fail(res, 'Return assigned asset before deleting', 400);
  db.prepare('UPDATE assets SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?').run(asset.id);
  logAudit({ user: req.user, action: 'DELETE', entityType: 'asset', entityId: asset.id, ip: req.ip });
  return ok(res, null, 'Asset archived');
});

router.get('/:id/history', (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);
  const rows = db.prepare(`
    SELECT aa.*, e.emp_code, e.display_name FROM asset_assignments aa
    JOIN employees e ON e.id = aa.employee_id WHERE aa.asset_id = ? ORDER BY aa.issued_at DESC
  `).all(asset.id);
  return ok(res, rows);
});

router.get('/:id/qr', (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);
  return ok(res, {
    asset_code: asset.asset_code,
    asset_tag: asset.asset_tag,
    serial_number: asset.serial_number,
    qr_text: `IT-EMS|${asset.asset_code}|${asset.brand} ${asset.model}|SN:${asset.serial_number}`,
    url: `${getPublicBaseUrl(req)}/#/assets/${asset.asset_code}`,
  });
});

router.post('/:id/assign', requireRole('super_admin', 'it_admin'), (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);
  if (asset.status === 'Assigned') return fail(res, 'Asset is already assigned to an employee. Return or transfer it first.', 400);
  if (asset.status === 'Under Repair') return fail(res, 'Cannot assign an asset that is Under Repair.', 400);

  const { employee_id, issued_at, issue_condition = 'Good', accessories_issued = [], purpose = 'Workstation Allocation', notes = '' } = req.body || {};
  if (!employee_id) return fail(res, 'employee_id is required', 400);
  const emp = db.prepare('SELECT id, emp_code, display_name FROM employees WHERE id = ? AND deleted_at IS NULL').get(Number(employee_id));
  if (!emp) return fail(res, 'Target employee not found', 404);

  const activeExists = db.prepare('SELECT id FROM asset_assignments WHERE asset_id = ? AND returned_at IS NULL').get(asset.id);
  if (activeExists) return fail(res, 'Asset already has an active assignment record', 400);

  const issueTs = issued_at || new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.transaction(() => {
    db.prepare(`
      INSERT INTO asset_assignments (asset_id, employee_id, issued_at, issued_by, issue_condition, accessories_issued, purpose, ack_at, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?)
    `).run(asset.id, emp.id, issueTs, req.user.employee_id || 5, issue_condition, JSON.stringify(accessories_issued), purpose, notes);
    db.prepare("UPDATE assets SET status = 'Assigned', current_employee_id = ?, condition = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(emp.id, issue_condition, asset.id);
  })();

  logAudit({ user: req.user, action: 'ASSIGN_ASSET', entityType: 'asset', entityId: asset.id, newValues: { asset_code: asset.asset_code, employee_id: emp.id, issued_at: issueTs }, ip: req.ip });
  return ok(res, resolveAsset(db, asset.id), `Assigned ${asset.asset_code} to ${emp.display_name}`);
});

router.post('/:id/return', requireRole('super_admin', 'it_admin'), (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);

  const active = db.prepare('SELECT * FROM asset_assignments WHERE asset_id = ? AND returned_at IS NULL ORDER BY id DESC LIMIT 1').get(asset.id);
  if (!active) return fail(res, 'No active assignment found for this asset', 400);

  const { returned_at, return_condition = 'Good', damage_notes = '', accessories_returned = [], data_wiped = true, next_status = 'In Stock', notes = '' } = req.body || {};
  const retTs = returned_at || new Date().toISOString().replace('T', ' ').slice(0, 19);

  if (new Date(retTs) < new Date(active.issued_at)) {
    return fail(res, 'Return date cannot be earlier than issue date', 400);
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE asset_assignments
      SET returned_at = ?, received_by = ?, return_condition = ?, damage_notes = ?, accessories_returned = ?, data_wiped = ?, notes = COALESCE(?, notes)
      WHERE id = ?
    `).run(retTs, req.user.employee_id || 5, return_condition, damage_notes, JSON.stringify(accessories_returned), data_wiped ? 1 : 0, notes || null, active.id);
    db.prepare('UPDATE assets SET status = ?, current_employee_id = NULL, condition = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(next_status, return_condition, asset.id);
  })();

  logAudit({ user: req.user, action: 'RETURN_ASSET', entityType: 'asset', entityId: asset.id, newValues: { returned_at: retTs, return_condition }, ip: req.ip });
  return ok(res, resolveAsset(db, asset.id), `Returned ${asset.asset_code} to ${next_status}`);
});

router.post('/:id/transfer', requireRole('super_admin', 'it_admin'), (req, res) => {
  const db = getDb();
  const asset = resolveAsset(db, req.params.id);
  if (!asset) return fail(res, 'Asset not found', 404);
  const { to_employee_id, notes = 'Direct employee transfer' } = req.body || {};
  if (!to_employee_id) return fail(res, 'to_employee_id is required', 400);

  const target = db.prepare('SELECT id, display_name FROM employees WHERE id = ? AND deleted_at IS NULL').get(Number(to_employee_id));
  if (!target) return fail(res, 'Target employee not found', 404);

  const nowTs = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.transaction(() => {
    const active = db.prepare('SELECT * FROM asset_assignments WHERE asset_id = ? AND returned_at IS NULL').get(asset.id);
    if (active) {
      db.prepare('UPDATE asset_assignments SET returned_at = ?, received_by = ?, return_condition = ?, data_wiped = 1, notes = ? WHERE id = ?').run(
        nowTs, req.user.employee_id || 5, asset.condition, `Transferred to ${target.display_name}`, active.id
      );
    }
    db.prepare('INSERT INTO asset_assignments (asset_id, employee_id, issued_at, issued_by, issue_condition, accessories_issued, purpose, ack_at, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      asset.id, target.id, nowTs, req.user.employee_id || 5, asset.condition, '["Charger"]', 'Asset Transfer', nowTs, notes
    );
    db.prepare("UPDATE assets SET status = 'Assigned', current_employee_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(target.id, asset.id);
  })();

  logAudit({ user: req.user, action: 'TRANSFER_ASSET', entityType: 'asset', entityId: asset.id, newValues: { to_employee_id: target.id }, ip: req.ip });
  return ok(res, resolveAsset(db, asset.id), `Transferred ${asset.asset_code} to ${target.display_name}`);
});

router.get('/:id/handover-pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const asset = resolveAsset(db, req.params.id);
    if (!asset) return fail(res, 'Asset not found', 404);
    const assign = db.prepare('SELECT * FROM asset_assignments WHERE asset_id = ? ORDER BY id DESC LIMIT 1').get(asset.id) || {};
    const emp = assign.employee_id
      ? db.prepare('SELECT e.*, d.name AS department_name FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?').get(assign.employee_id)
      : { display_name: 'Unassigned Stock', emp_code: '-', department_name: '-' };
    let acc = [];
    try { acc = JSON.parse(assign.accessories_issued || '[]'); } catch {}

    const { buffer, contentType, disposition } = await callPyBinary('/py/asset-handover-pdf', {
      mode: assign.returned_at ? 'RETURN' : 'HANDOVER',
      asset,
      employee: emp,
      assignment: { ...assign, accessories_issued: acc },
    });
    res.setHeader('Content-Type', contentType);
    if (disposition) res.setHeader('Content-Disposition', disposition);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
