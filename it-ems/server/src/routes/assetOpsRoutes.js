const express = require('express');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { encryptField } = require('../utils/crypto');
const { logAudit } = require('../services/auditService');

const router = express.Router();
router.use(authenticate);

// Asset Categories & Dynamic Fields
router.get('/asset-categories', (req, res) => {
  const db = getDb();
  const cats = db.prepare('SELECT * FROM asset_categories ORDER BY id ASC').all();
  const fields = db.prepare('SELECT * FROM asset_category_fields ORDER BY id ASC').all();
  const result = cats.map((c) => ({
    ...c,
    fields: fields.filter((f) => f.category_id === c.id),
  }));
  return ok(res, result);
});

router.post('/asset-categories', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { name, prefix = 'AST', icon = 'bi-hdd', description = '', fields = [] } = req.body || {};
  if (!name) return fail(res, 'Category name is required', 400);
  const db = getDb();
  const catId = db.transaction(() => {
    const r = db.prepare('INSERT INTO asset_categories (name, prefix, icon, description) VALUES (?, ?, ?, ?)').run(name, prefix, icon, description);
    const cid = r.lastInsertRowid;
    const insF = db.prepare('INSERT INTO asset_category_fields (category_id, field_key, field_label, field_type, options, is_required) VALUES (?, ?, ?, ?, ?, ?)');
    for (const f of fields) {
      insF.run(cid, f.field_key, f.field_label, f.field_type || 'text', f.options || null, f.is_required ? 1 : 0);
    }
    return cid;
  })();
  return ok(res, { id: catId }, 'Asset category created', 201);
});

// Asset Kits + 1-click Assign Standard Kit
router.get('/asset-kits', (req, res) => {
  const db = getDb();
  const kits = db.prepare('SELECT * FROM asset_kits ORDER BY id ASC').all();
  const items = db.prepare(`
    SELECT ki.*, c.name AS category_name FROM asset_kit_items ki
    JOIN asset_categories c ON c.id = ki.category_id
  `).all();
  return ok(res, kits.map((k) => ({ ...k, items: items.filter((i) => i.kit_id === k.id) })));
});

router.post('/asset-kits/:kitId/assign', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { employee_id } = req.body || {};
  if (!employee_id) return fail(res, 'employee_id is required', 400);
  const db = getDb();
  const kit = db.prepare('SELECT * FROM asset_kits WHERE id = ?').get(Number(req.params.kitId));
  if (!kit) return fail(res, 'Asset kit not found', 404);
  const items = db.prepare('SELECT * FROM asset_kit_items WHERE kit_id = ?').all(kit.id);

  const assigned = [];
  const unavailable = [];
  const nowTs = new Date().toISOString().replace('T', ' ').slice(0, 19);

  db.transaction(() => {
    for (const item of items) {
      const avail = db.prepare("SELECT id, asset_code, brand, model FROM assets WHERE category_id = ? AND status = 'In Stock' AND deleted_at IS NULL LIMIT 1").get(item.category_id);
      if (avail) {
        db.prepare("UPDATE assets SET status = 'Assigned', current_employee_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(Number(employee_id), avail.id);
        db.prepare('INSERT INTO asset_assignments (asset_id, employee_id, issued_at, issued_by, issue_condition, purpose, ack_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
          avail.id, Number(employee_id), nowTs, req.user.employee_id || 5, 'Good', `${kit.name} Allocation`, nowTs
        );
        assigned.push(avail);
      } else {
        unavailable.push(item.recommended_spec);
      }
    }
  })();

  logAudit({ user: req.user, action: 'ASSIGN_KIT', entityType: 'asset_kit', entityId: kit.id, newValues: { employee_id, assignedCount: assigned.length }, ip: req.ip });
  return ok(res, { kit: kit.name, assigned, unavailable }, `Assigned ${assigned.length} item(s) from ${kit.name}`);
});

// Software Licenses
router.get('/software-licenses', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT l.*,
      (SELECT COUNT(*) FROM license_assignments la WHERE la.license_id = l.id AND la.status = 'Active') AS used_seats
    FROM software_licenses l ORDER BY l.id ASC
  `).all();
  const assignments = db.prepare(`
    SELECT la.*, e.emp_code, e.display_name, d.name AS department_name
    FROM license_assignments la
    JOIN employees e ON e.id = la.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    WHERE la.status = 'Active'
  `).all();
  return ok(res, rows.map((l) => ({
    ...l,
    available_seats: l.total_seats - l.used_seats,
    over_allocated: l.used_seats > l.total_seats,
    holders: assignments.filter((a) => a.license_id === l.id),
  })));
});

router.post('/software-licenses', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { name, vendor, license_type = 'Per Seat', total_seats = 10, cost_per_seat_inr = 0, renewal_date, license_key = 'XXXX-XXXX-0000' } = req.body || {};
  if (!name || !vendor) return fail(res, 'name and vendor are required', 400);
  const db = getDb();
  const r = db.prepare(`
    INSERT INTO software_licenses (name, vendor, license_type, total_seats, cost_per_seat_paise, total_cost_paise, renewal_date, license_key_enc, license_key_masked, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
  `).run(name, vendor, license_type, Number(total_seats), Math.round(cost_per_seat_inr * 100), Math.round(cost_per_seat_inr * total_seats * 100), renewal_date || null, encryptField(license_key), `XXXX-${String(license_key).slice(-4)}`);
  return ok(res, { id: r.lastInsertRowid }, 'Software license added', 201);
});

router.post('/software-licenses/:id/assign', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { employee_id } = req.body || {};
  if (!employee_id) return fail(res, 'employee_id required', 400);
  const db = getDb();
  const licId = Number(req.params.id);
  const today = new Date().toISOString().slice(0, 10);
  try {
    db.prepare("INSERT INTO license_assignments (license_id, employee_id, assigned_at, assigned_by, status) VALUES (?, ?, ?, ?, 'Active')").run(
      licId, Number(employee_id), today, req.user.employee_id || 5
    );
  } catch {
    return fail(res, 'Employee already holds an active seat for this license', 409);
  }
  logAudit({ user: req.user, action: 'ASSIGN_LICENSE', entityType: 'software_license', entityId: licId, newValues: { employee_id }, ip: req.ip });
  return ok(res, null, 'License seat assigned');
});

router.post('/software-licenses/:id/revoke', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { employee_id } = req.body || {};
  const db = getDb();
  db.prepare("UPDATE license_assignments SET status = 'Revoked', revoked_at = CURRENT_TIMESTAMP WHERE license_id = ? AND employee_id = ? AND status = 'Active'").run(
    Number(req.params.id), Number(employee_id)
  );
  return ok(res, null, 'License seat revoked');
});

// Maintenance & Tickets
router.get('/maintenance', (req, res) => {
  const db = getDb();
  const tickets = db.prepare(`
    SELECT t.*, a.asset_code, a.brand, a.model, e.display_name AS reporter_name
    FROM asset_tickets t
    JOIN assets a ON a.id = t.asset_id
    LEFT JOIN employees e ON e.id = t.reported_by
    ORDER BY t.id DESC
  `).all();
  const records = db.prepare(`
    SELECT m.*, a.asset_code, a.brand, a.model
    FROM asset_maintenance m JOIN assets a ON a.id = m.asset_id
    ORDER BY m.id DESC
  `).all();
  return ok(res, { tickets, records });
});

router.post('/maintenance', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { asset_id, maintenance_type = 'Repair', vendor = 'Authorized Care', issue_summary, cost_inr = 0, priority = 'Medium', upgrade_details = null } = req.body || {};
  if (!asset_id) return fail(res, 'asset_id required', 400);
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const countT = db.prepare('SELECT COUNT(*) AS c FROM asset_tickets').get().c;
  const tktCode = `TKT-${String(countT + 1).padStart(4, '0')}`;

  db.transaction(() => {
    let ticketId = null;
    if (maintenance_type === 'Repair' && issue_summary) {
      const tr = db.prepare("INSERT INTO asset_tickets (ticket_code, asset_id, reported_by, reported_at, issue_summary, priority, status, assigned_to) VALUES (?, ?, ?, ?, ?, ?, 'In Progress', ?)").run(
        tktCode, Number(asset_id), req.user.employee_id || 5, today, issue_summary, priority, req.user.employee_id || 5
      );
      ticketId = tr.lastInsertRowid;
      db.prepare("UPDATE assets SET status = 'Under Repair', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(Number(asset_id));
    }
    db.prepare("INSERT INTO asset_maintenance (asset_id, ticket_id, maintenance_type, vendor, sent_date, cost_paise, upgrade_details, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      Number(asset_id), ticketId, maintenance_type, vendor, today, Math.round(Number(cost_inr) * 100), upgrade_details,
      maintenance_type === 'Upgrade' ? 'Completed' : 'In Progress', issue_summary || upgrade_details
    );
  })();
  return ok(res, null, 'Maintenance record created', 201);
});

router.patch('/maintenance/tickets/:id', requireRole('super_admin', 'it_admin'), (req, res) => {
  const { status = 'Resolved', resolution_notes = 'Repaired and verified', cost_inr } = req.body || {};
  const db = getDb();
  const tkt = db.prepare('SELECT * FROM asset_tickets WHERE id = ?').get(Number(req.params.id));
  if (!tkt) return fail(res, 'Ticket not found', 404);
  const today = new Date().toISOString().slice(0, 10);

  db.transaction(() => {
    db.prepare('UPDATE asset_tickets SET status = ?, resolved_at = ?, resolution_notes = ? WHERE id = ?').run(status, today, resolution_notes, tkt.id);
    if (status === 'Resolved' || status === 'Closed') {
      db.prepare("UPDATE asset_maintenance SET status = 'Completed', actual_return_date = ?, cost_paise = COALESCE(?, cost_paise) WHERE ticket_id = ?").run(
        today, cost_inr !== undefined ? Math.round(Number(cost_inr) * 100) : null, tkt.id
      );
      const asset = db.prepare('SELECT current_employee_id FROM assets WHERE id = ?').get(tkt.asset_id);
      db.prepare('UPDATE assets SET status = ? WHERE id = ?').run(asset?.current_employee_id ? 'Assigned' : 'In Stock', tkt.asset_id);
    }
  })();
  return ok(res, null, 'Ticket updated');
});

// System access revoke/grant
router.patch('/system-access/:id/revoke', requireRole('super_admin', 'it_admin'), (req, res) => {
  const db = getDb();
  db.prepare("UPDATE system_access SET status = 'Revoked', revoked_at = CURRENT_TIMESTAMP, revoked_by = ? WHERE id = ?").run(req.user.employee_id || 5, Number(req.params.id));
  return ok(res, null, 'System access revoked');
});

module.exports = router;
