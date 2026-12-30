const express = require('express');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');
const { callPyBinary } = require('../utils/pyClient');
const { seedDatabase } = require('../../seed/seed');

const router = express.Router();
router.use(authenticate);

// ANNOUNCEMENTS
router.get('/announcements', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT a.*, e.display_name AS author_name, g.title AS author_role
    FROM announcements a
    LEFT JOIN employees e ON e.id = a.published_by
    LEFT JOIN designations g ON g.id = e.designation_id
    ORDER BY a.pinned DESC, a.id DESC
  `).all();
  return ok(res, rows);
});

router.post('/announcements', requireRole('super_admin'), (req, res) => {
  const { title, content, category = 'General', priority = 'Normal', pinned = 0 } = req.body || {};
  if (!title || !content) return fail(res, 'title and content required', 400);
  const db = getDb();
  const r = db.prepare('INSERT INTO announcements (title, content, category, priority, pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)').run(
    title, content, category, priority, pinned ? 1 : 0, req.user.employee_id || 1
  );
  return ok(res, { id: r.lastInsertRowid }, 'Announcement published', 201);
});

// POLICIES
router.get('/policies', (req, res) => {
  const db = getDb();
  const totalActive = db.prepare("SELECT COUNT(*) AS c FROM employees WHERE status IN ('Active','On Notice','On Leave') AND deleted_at IS NULL").get().c;
  const rows = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM policy_acknowledgements pa WHERE pa.policy_id = p.id) AS ack_count,
      (SELECT COUNT(*) FROM policy_acknowledgements pa WHERE pa.policy_id = p.id AND pa.employee_id = ?) AS user_acknowledged
    FROM policies p ORDER BY p.id ASC
  `).all(req.user.employee_id || -1);
  return ok(res, rows.map((r) => ({ ...r, total_employees: totalActive })));
});

router.post('/policies/:id/acknowledge', (req, res) => {
  const db = getDb();
  if (!req.user.employee_id) return fail(res, 'Employee profile required', 400);
  db.prepare('INSERT OR IGNORE INTO policy_acknowledgements (policy_id, employee_id) VALUES (?, ?)').run(
    Number(req.params.id), req.user.employee_id
  );
  return ok(res, null, 'Policy acknowledged');
});

// NOTIFICATIONS
router.get('/notifications', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY is_read ASC, id DESC LIMIT 30').all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user.id).c;
  return ok(res, { items: rows, unread });
});

router.patch('/notifications/read-all', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  return ok(res, null, 'Notifications marked as read');
});

// REPORTS (JSON + CSV/XLSX/PDF via Python service)
router.get('/reports/:type', async (req, res, next) => {
  try {
    if (req.user.role_name === 'employee') return fail(res, 'Access denied: reports are restricted', 403);
    const db = getDb();
    const { type } = req.params;
    const format = String(req.query.format || 'json').toLowerCase();
    let title = type.replace(/_/g, ' ').toUpperCase();
    let rows = [];
    let columns = [];

    if (type === 'headcount') {
      title = 'Department Headcount Report';
      rows = db.prepare(`
        SELECT d.code, d.name AS department, COUNT(e.id) AS total,
               SUM(CASE WHEN e.status = 'Active' THEN 1 ELSE 0 END) AS active,
               SUM(CASE WHEN e.work_mode = 'Hybrid' THEN 1 ELSE 0 END) AS hybrid,
               SUM(CASE WHEN e.work_mode = 'Remote' THEN 1 ELSE 0 END) AS remote
        FROM departments d LEFT JOIN employees e ON e.department_id = d.id AND e.deleted_at IS NULL
        GROUP BY d.id ORDER BY total DESC
      `).all();
      columns = ['code', 'department', 'total', 'active', 'hybrid', 'remote'];
    } else if (type === 'attrition') {
      title = 'Attrition & Exits Report';
      rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department, g.title AS designation,
               e.doj, e.notice_date, e.last_working_day, e.status
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations g ON g.id = e.designation_id
        WHERE e.status IN ('On Notice','Resigned','Terminated')
      `).all();
      columns = ['emp_code', 'display_name', 'department', 'designation', 'doj', 'notice_date', 'last_working_day', 'status'];
    } else if (type === 'department_cost' || type === 'salary_register') {
      if (!['super_admin', 'hr'].includes(req.user.role_name)) return fail(res, 'Access denied to financial reports', 403);
      if (type === 'department_cost') {
        title = 'Department Monthly Payroll Cost';
        rows = db.prepare(`
          SELECT d.name AS department, COUNT(e.id) AS headcount,
                 ROUND(SUM(s.annual_ctc_paise) / 100.0, 2) AS total_annual_ctc_inr,
                 ROUND(SUM(s.monthly_gross_paise) / 100.0, 2) AS monthly_gross_inr,
                 ROUND(SUM(s.monthly_net_paise) / 100.0, 2) AS monthly_net_inr
          FROM departments d
          JOIN employees e ON e.department_id = d.id AND e.deleted_at IS NULL
          JOIN salary_structures s ON s.employee_id = e.id AND s.is_current = 1
          GROUP BY d.id ORDER BY monthly_gross_inr DESC
        `).all();
        columns = ['department', 'headcount', 'total_annual_ctc_inr', 'monthly_gross_inr', 'monthly_net_inr'];
      } else {
        title = 'Employee Salary Register';
        rows = db.prepare(`
          SELECT e.emp_code, e.display_name, d.name AS department,
                 ROUND(s.annual_ctc_paise / 100.0, 2) AS annual_ctc_inr,
                 ROUND(s.monthly_gross_paise / 100.0, 2) AS monthly_gross_inr,
                 ROUND(s.monthly_net_paise / 100.0, 2) AS monthly_net_inr
          FROM employees e
          LEFT JOIN departments d ON d.id = e.department_id
          JOIN salary_structures s ON s.employee_id = e.id AND s.is_current = 1
          WHERE e.deleted_at IS NULL ORDER BY e.emp_code
        `).all();
        columns = ['emp_code', 'display_name', 'department', 'annual_ctc_inr', 'monthly_gross_inr', 'monthly_net_inr'];
      }
    } else if (type === 'asset_register') {
      title = 'IT Asset Register';
      rows = db.prepare(`
        SELECT a.asset_code, c.name AS category, a.brand, a.model, a.serial_number, a.status, a.condition,
               a.purchase_date, a.warranty_end, COALESCE(e.emp_code || ' ' || e.display_name, 'In Pool') AS assigned_to
        FROM assets a
        JOIN asset_categories c ON c.id = a.category_id
        LEFT JOIN employees e ON e.id = a.current_employee_id
        WHERE a.deleted_at IS NULL ORDER BY a.id ASC
      `).all();
      columns = ['asset_code', 'category', 'brand', 'model', 'serial_number', 'status', 'condition', 'purchase_date', 'warranty_end', 'assigned_to'];
    } else if (type === 'license_utilisation') {
      title = 'Software License Utilisation';
      rows = db.prepare(`
        SELECT l.name, l.vendor, l.license_type, l.total_seats,
               (SELECT COUNT(*) FROM license_assignments la WHERE la.license_id = l.id AND la.status = 'Active') AS used_seats,
               l.renewal_date
        FROM software_licenses l
      `).all();
      columns = ['name', 'vendor', 'license_type', 'total_seats', 'used_seats', 'renewal_date'];
    } else if (type === 'bench_report') {
      title = 'Engineering Bench & Availability Report';
      rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department, g.title AS designation, e.bench_status,
               (SELECT GROUP_CONCAT(sk.skill_name, ', ') FROM employee_skills sk WHERE sk.employee_id = e.id) AS skills
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations g ON g.id = e.designation_id
        WHERE e.bench_status = 'On Bench' AND e.deleted_at IS NULL
      `).all();
      columns = ['emp_code', 'display_name', 'department', 'designation', 'bench_status', 'skills'];
    } else if (type === 'certification_expiry') {
      title = 'Expiring Certifications & Compliance';
      rows = db.prepare(`
        SELECT e.emp_code, e.display_name, c.name AS certification, c.issuer, c.issue_date, c.expiry_date, c.credential_id
        FROM employee_certifications c JOIN employees e ON e.id = c.employee_id
        ORDER BY c.expiry_date ASC
      `).all();
      columns = ['emp_code', 'display_name', 'certification', 'issuer', 'issue_date', 'expiry_date', 'credential_id'];
    } else if (type === 'attendance_summary') {
      title = '30-Day Attendance Summary';
      rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department,
               SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_days,
               SUM(CASE WHEN a.status = 'WFH' THEN 1 ELSE 0 END) AS wfh_days,
               SUM(CASE WHEN a.status = 'Leave' THEN 1 ELSE 0 END) AS leave_days,
               SUM(a.is_late) AS late_marks
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN attendance_records a ON a.employee_id = e.id AND a.att_date >= date('now', '-30 days')
        WHERE e.deleted_at IS NULL GROUP BY e.id ORDER BY e.emp_code
      `).all();
      columns = ['emp_code', 'display_name', 'department', 'present_days', 'wfh_days', 'leave_days', 'late_marks'];
    } else if (type === 'leave_balance') {
      title = 'Employee Leave Balance Register';
      rows = db.prepare(`
        SELECT e.emp_code, e.display_name, lt.name AS leave_type, lb.allocated, lb.used, lb.pending, lb.balance
        FROM leave_balances lb
        JOIN employees e ON e.id = lb.employee_id
        JOIN leave_types lt ON lt.id = lb.leave_type_id
        WHERE lb.year = ? AND lt.id <= 3 ORDER BY e.emp_code, lt.id
      `).all(new Date().getFullYear());
      columns = ['emp_code', 'display_name', 'leave_type', 'allocated', 'used', 'pending', 'balance'];
    } else {
      return fail(res, `Unknown report type: ${type}`, 404);
    }

    if (format === 'json') {
      return ok(res, { title, columns, rows });
    }
    const { buffer, contentType, disposition } = await callPyBinary('/py/report-excel', {
      title,
      format,
      columns,
      rows,
    });
    res.setHeader('Content-Type', contentType);
    if (disposition) res.setHeader('Content-Disposition', disposition);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// AUDIT LOGS
router.get('/audit-logs', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const { search = '', action = '', page = 1, limit = 30 } = req.query;
  const where = [];
  const params = [];
  if (search) {
    const like = `%${search}%`;
    where.push('(user_email LIKE ? OR entity_type LIKE ? OR entity_id LIKE ? OR new_values LIKE ?)');
    params.push(like, like, like, like);
  }
  if (action) {
    where.push('action = ?');
    params.push(action);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`).get(...params).cnt;
  const rows = db.prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(
    ...params, Number(limit), (Number(page) - 1) * Number(limit)
  );
  return ok(res, rows, 'Audit logs', 200, { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) });
});

// ORGANIZATION SETUP & SETTINGS
router.get('/departments', (req, res) => {
  const db = getDb();
  return ok(res, db.prepare(`
    SELECT d.*, (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.deleted_at IS NULL) AS headcount
    FROM departments d WHERE d.deleted_at IS NULL ORDER BY d.name
  `).all());
});

router.post('/departments', requireRole('super_admin', 'hr'), (req, res) => {
  const { code, name, cost_center = '', description = '' } = req.body || {};
  if (!code || !name) return fail(res, 'code and name required', 400);
  const db = getDb();
  const r = db.prepare('INSERT INTO departments (code, name, cost_center, description) VALUES (?, ?, ?, ?)').run(code.toUpperCase(), name, cost_center, description);
  return ok(res, { id: r.lastInsertRowid }, 'Department created', 201);
});

router.delete('/departments/:id', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const inUse = db.prepare('SELECT COUNT(*) AS c FROM employees WHERE department_id = ? AND deleted_at IS NULL').get(Number(req.params.id)).c;
  if (inUse > 0) return fail(res, `Cannot delete department: ${inUse} active employee(s) are assigned to it`, 400);
  db.prepare('UPDATE departments SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?').run(Number(req.params.id));
  return ok(res, null, 'Department deleted');
});

router.get('/designations', (req, res) => ok(res, getDb().prepare('SELECT * FROM designations WHERE deleted_at IS NULL ORDER BY level, title').all()));
router.get('/locations', (req, res) => ok(res, getDb().prepare('SELECT * FROM locations WHERE deleted_at IS NULL ORDER BY is_hq DESC, name').all()));
router.get('/shifts', (req, res) => ok(res, getDb().prepare('SELECT * FROM shifts ORDER BY id').all()));
router.get('/roles', requireRole('super_admin'), (req, res) => ok(res, getDb().prepare('SELECT * FROM roles ORDER BY id').all()));

router.get('/settings', (req, res) => {
  const rows = getDb().prepare('SELECT * FROM settings ORDER BY key').all();
  return ok(res, rows);
});

router.put('/settings', requireRole('super_admin'), (req, res) => {
  const db = getDb();
  const stmt = db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP');
  db.transaction(() => {
    for (const [k, v] of Object.entries(req.body || {})) {
      stmt.run(k, String(v));
    }
  })();
  logAudit({ user: req.user, action: 'UPDATE_SETTINGS', entityType: 'settings', newValues: req.body, ip: req.ip });
  return ok(res, null, 'Settings saved');
});

router.post('/admin/reset-demo', requireRole('super_admin'), (req, res) => {
  const result = seedDatabase({ force: true });
  logAudit({ user: req.user, action: 'RESET_DEMO', entityType: 'system', newValues: result, ip: req.ip });
  return ok(res, result, 'Demo dataset has been restored to original state');
});

router.get('/admin/backup', requireRole('super_admin'), (req, res) => {
  const db = getDb();
  const backup = {
    exported_at: new Date().toISOString(),
    employees: db.prepare('SELECT * FROM employees').all(),
    departments: db.prepare('SELECT * FROM departments').all(),
    assets: db.prepare('SELECT * FROM assets').all(),
    payroll_runs: db.prepare('SELECT * FROM payroll_runs').all(),
    settings: db.prepare('SELECT * FROM settings').all(),
  };
  res.setHeader('Content-Disposition', 'attachment; filename="technova_ems_backup.json"');
  return res.json(backup);
});

module.exports = router;
