const express = require('express');
const { getDb } = require('../../db/database');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');
const { callPyBinary } = require('../utils/pyClient');
const { seedDatabase } = require('../../seed/seed');
const { ok, fail } = require('../utils/response');

const router = express.Router();

function buildReportData(db, type, { from = '', to = '' }) {
  switch (type) {
    case 'headcount': {
      const rows = db.prepare(`
        SELECT d.name AS department, COUNT(e.id) AS total_employees,
               SUM(CASE WHEN e.status = 'Active' THEN 1 ELSE 0 END) AS active,
               SUM(CASE WHEN e.work_mode = 'Hybrid' THEN 1 ELSE 0 END) AS hybrid,
               SUM(CASE WHEN e.work_mode = 'Remote' THEN 1 ELSE 0 END) AS remote,
               SUM(CASE WHEN e.work_mode = 'On-site' THEN 1 ELSE 0 END) AS onsite
        FROM departments d LEFT JOIN employees e ON e.department_id = d.id AND e.deleted_at IS NULL
        GROUP BY d.id ORDER BY total_employees DESC
      `).all();
      return { title: 'Headcount Report', columns: ['department', 'total_employees', 'active', 'hybrid', 'remote', 'onsite'], rows };
    }
    case 'attrition': {
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department, des.title AS designation,
               e.doj, e.last_working_day, e.status
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations des ON des.id = e.designation_id
        WHERE e.status IN ('On Notice','Resigned','Terminated')
        ORDER BY e.last_working_day DESC
      `).all();
      return { title: 'Attrition & Exits Report', columns: ['emp_code', 'display_name', 'department', 'designation', 'doj', 'last_working_day', 'status'], rows };
    }
    case 'joiners': {
      const where = ["e.deleted_at IS NULL"];
      const params = [];
      if (from) { where.push('e.doj >= ?'); params.push(from); }
      if (to) { where.push('e.doj <= ?'); params.push(to); }
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department, des.title AS designation, e.doj, e.employment_type, l.name AS location
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations des ON des.id = e.designation_id
        LEFT JOIN locations l ON l.id = e.location_id
        WHERE ${where.join(' AND ')}
        ORDER BY e.doj DESC
      `).all(...params);
      return { title: 'New Joiners Report', columns: ['emp_code', 'display_name', 'department', 'designation', 'doj', 'employment_type', 'location'], rows };
    }
    case 'department_cost': {
      const rows = db.prepare(`
        SELECT d.name AS department, COUNT(e.id) AS headcount,
               ROUND(COALESCE(SUM(s.annual_ctc_paise), 0) / 100.0, 2) AS total_annual_ctc_inr,
               ROUND(COALESCE(SUM(s.monthly_gross_paise), 0) / 100.0, 2) AS monthly_gross_inr
        FROM departments d
        LEFT JOIN employees e ON e.department_id = d.id AND e.deleted_at IS NULL
        LEFT JOIN salary_structures s ON s.employee_id = e.id AND s.is_current = 1
        GROUP BY d.id ORDER BY total_annual_ctc_inr DESC
      `).all();
      return { title: 'Department Salary Cost', columns: ['department', 'headcount', 'total_annual_ctc_inr', 'monthly_gross_inr'], rows };
    }
    case 'salary_register': {
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department,
               ROUND(s.annual_ctc_paise / 100.0, 2) AS annual_ctc_inr,
               ROUND(s.monthly_gross_paise / 100.0, 2) AS monthly_gross_inr,
               ROUND(s.monthly_net_paise / 100.0, 2) AS monthly_net_inr
        FROM employees e
        JOIN salary_structures s ON s.employee_id = e.id AND s.is_current = 1
        LEFT JOIN departments d ON d.id = e.department_id
        WHERE e.deleted_at IS NULL
        ORDER BY e.emp_code
      `).all();
      return { title: 'Salary Register', columns: ['emp_code', 'display_name', 'department', 'annual_ctc_inr', 'monthly_gross_inr', 'monthly_net_inr'], rows };
    }
    case 'attendance_summary': {
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department,
               SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_days,
               SUM(CASE WHEN a.status = 'WFH' THEN 1 ELSE 0 END) AS wfh_days,
               SUM(CASE WHEN a.status = 'Leave' THEN 1 ELSE 0 END) AS leave_days,
               SUM(CASE WHEN a.is_late = 1 THEN 1 ELSE 0 END) AS late_marks
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN attendance_records a ON a.employee_id = e.id
        WHERE e.deleted_at IS NULL
        GROUP BY e.id ORDER BY e.emp_code
      `).all();
      return { title: 'Attendance Summary (90 Days)', columns: ['emp_code', 'display_name', 'department', 'present_days', 'wfh_days', 'leave_days', 'late_marks'], rows };
    }
    case 'leave_balance': {
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, lt.code AS leave_type, lb.allocated, lb.used, lb.pending, lb.balance
        FROM leave_balances lb
        JOIN employees e ON e.id = lb.employee_id
        JOIN leave_types lt ON lt.id = lb.leave_type_id
        WHERE lb.year = ? AND lt.code IN ('CL','SL','EL')
        ORDER BY e.emp_code, lt.id
      `).all(new Date().getFullYear());
      return { title: 'Leave Balance Report', columns: ['emp_code', 'display_name', 'leave_type', 'allocated', 'used', 'pending', 'balance'], rows };
    }
    case 'asset_register': {
      const rows = db.prepare(`
        SELECT a.asset_code, c.name AS category, a.brand, a.model, a.serial_number, a.status, a.condition,
               a.purchase_date, a.warranty_end, COALESCE(e.emp_code, '-') AS assigned_emp_code,
               COALESCE(e.display_name, 'In Stock / Pool') AS assigned_to
        FROM assets a
        JOIN asset_categories c ON c.id = a.category_id
        LEFT JOIN employees e ON e.id = a.current_employee_id
        WHERE a.deleted_at IS NULL
        ORDER BY a.asset_code
      `).all();
      return { title: 'IT Asset Register', columns: ['asset_code', 'category', 'brand', 'model', 'serial_number', 'status', 'condition', 'purchase_date', 'warranty_end', 'assigned_emp_code', 'assigned_to'], rows };
    }
    case 'license_utilisation': {
      const rows = db.prepare(`
        SELECT l.name, l.vendor, l.license_type, l.total_seats,
               (SELECT COUNT(*) FROM license_assignments la WHERE la.license_id = l.id AND la.status = 'Active') AS used_seats,
               l.renewal_date, ROUND(l.total_cost_paise / 100.0, 2) AS total_cost_inr
        FROM software_licenses l ORDER BY l.name
      `).all();
      return { title: 'Software License Utilisation', columns: ['name', 'vendor', 'license_type', 'total_seats', 'used_seats', 'renewal_date', 'total_cost_inr'], rows };
    }
    case 'bench_report': {
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, d.name AS department, des.title AS designation, e.bench_status,
               (SELECT GROUP_CONCAT(skill_name, ', ') FROM employee_skills WHERE employee_id = e.id) AS skills
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations des ON des.id = e.designation_id
        WHERE e.deleted_at IS NULL AND e.bench_status = 'On Bench'
      `).all();
      return { title: 'Bench & Available Talent Report', columns: ['emp_code', 'display_name', 'department', 'designation', 'bench_status', 'skills'], rows };
    }
    case 'certification_expiry': {
      const rows = db.prepare(`
        SELECT e.emp_code, e.display_name, ec.name AS certification, ec.issuer, ec.issue_date, ec.expiry_date, ec.credential_id
        FROM employee_certifications ec
        JOIN employees e ON e.id = ec.employee_id
        ORDER BY ec.expiry_date ASC
      `).all();
      return { title: 'Certification Expiry Report', columns: ['emp_code', 'display_name', 'certification', 'issuer', 'issue_date', 'expiry_date', 'credential_id'], rows };
    }
    case 'unreturned_assets': {
      const rows = db.prepare(`
        SELECT a.asset_code, a.brand, a.model, a.serial_number, e.emp_code, e.display_name, e.status AS employee_status, e.last_working_day
        FROM assets a JOIN employees e ON e.id = a.current_employee_id
        WHERE a.deleted_at IS NULL AND e.status IN ('Resigned','Terminated')
      `).all();
      return { title: 'Unreturned Assets (Ex-Employees)', columns: ['asset_code', 'brand', 'model', 'serial_number', 'emp_code', 'display_name', 'employee_status', 'last_working_day'], rows };
    }
    default:
      return null;
  }
}

router.get('/reports/:type', authenticate, async (req, res, next) => {
  try {
    const db = getDb();
    const { type } = req.params;
    if (['salary_register', 'department_cost'].includes(type) && !['super_admin', 'hr'].includes(req.user.role_name)) {
      return fail(res, 'Financial reports are restricted to HR and Super Admin', 403);
    }
    const report = buildReportData(db, type, req.query);
    if (!report) return fail(res, `Unknown report type: ${type}`, 404);

    const format = (req.query.format || 'json').toLowerCase();
    if (format === 'json') {
      return ok(res, report);
    }
    const result = await callPyBinary('/py/report-excel', {
      title: report.title.replace(/\s+/g, '_'),
      format,
      columns: report.columns,
      rows: report.rows,
    });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${type}.${format}"`);
    return res.send(result.buffer);
  } catch (err) {
    next(err);
  }
});

// Audit logs
router.get('/audit-logs', authenticate, requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const { action = '', entity_type = '', search = '', page = 1, limit = 50 } = req.query;
  const where = [];
  const params = [];
  if (action) { where.push('action = ?'); params.push(action); }
  if (entity_type) { where.push('entity_type = ?'); params.push(entity_type); }
  if (search) {
    const q = `%${search.trim()}%`;
    where.push('(user_email LIKE ? OR action LIKE ? OR entity_type LIKE ? OR new_values LIKE ?)');
    params.push(q, q, q, q);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`).get(...params).cnt;
  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(limit) || 50));
  const rows = db.prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (pageNum - 1) * pageSize);
  return ok(res, rows, 'Audit logs retrieved', 200, { total, page: pageNum, limit: pageSize, totalPages: Math.ceil(total / pageSize) });
});

// Settings & Reset Demo
router.get('/settings', authenticate, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM settings ORDER BY key').all();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return ok(res, { list: rows, map });
});

router.put('/settings', authenticate, requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const updates = req.body || {};
  const stmt = db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP');
  for (const [k, v] of Object.entries(updates)) {
    stmt.run(k, String(v));
  }
  logAudit({ user: req.user, action: 'UPDATE_SETTINGS', entityType: 'settings', newValues: updates, ip: req.ip });
  return ok(res, { updated: true }, 'Settings saved');
});

router.post('/admin/reset-demo', authenticate, requireRole('super_admin'), (req, res) => {
  const result = seedDatabase({ force: true });
  logAudit({ user: req.user, action: 'RESET_DEMO', entityType: 'system', newValues: result, ip: req.ip });
  return ok(res, result, 'Demo dataset reset to original seed state');
});

router.get('/admin/backup', authenticate, requireRole('super_admin'), (req, res) => {
  const db = getDb();
  const backup = {
    exportedAt: new Date().toISOString(),
    employees: db.prepare('SELECT * FROM employees').all(),
    assets: db.prepare('SELECT * FROM assets').all(),
    departments: db.prepare('SELECT * FROM departments').all(),
    payroll_runs: db.prepare('SELECT * FROM payroll_runs').all(),
  };
  res.setHeader('Content-Disposition', 'attachment; filename="it_ems_backup.json"');
  return res.json(backup);
});

// Global Command Palette Search (Ctrl+K)
router.get('/search', authenticate, (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return ok(res, { employees: [], assets: [], projects: [], licenses: [] });
  const db = getDb();
  const like = `%${q}%`;
  const employees = db.prepare(`
    SELECT id, emp_code, display_name, work_email, avatar_color, status,
           (SELECT title FROM designations WHERE id = employees.designation_id) AS designation_title
    FROM employees
    WHERE deleted_at IS NULL AND (display_name LIKE ? OR emp_code LIKE ? OR work_email LIKE ?)
    LIMIT 6
  `).all(like, like, like);
  const assets = db.prepare(`
    SELECT id, asset_code, brand, model, serial_number, status
    FROM assets
    WHERE deleted_at IS NULL AND (asset_code LIKE ? OR brand LIKE ? OR model LIKE ? OR serial_number LIKE ?)
    LIMIT 6
  `).all(like, like, like, like);
  const projects = db.prepare('SELECT id, code, name, client_name FROM projects WHERE name LIKE ? OR code LIKE ? LIMIT 4').all(like, like);
  const licenses = db.prepare('SELECT id, name, vendor FROM software_licenses WHERE name LIKE ? OR vendor LIKE ? LIMIT 4').all(like, like);
  return ok(res, { employees, assets, projects, licenses });
});

module.exports = router;
