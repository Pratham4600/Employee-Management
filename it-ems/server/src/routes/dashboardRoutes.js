const express = require('express');
const { getDb } = require('../../db/database');
const { ok } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate);

router.get('/dashboard/summary', (req, res) => {
  const db = getDb();
  const role = req.user.role_name;
  const empId = req.user.employee_id;
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const empStats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('Active','On Notice','On Leave') THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS on_leave,
      SUM(CASE WHEN doj LIKE ? THEN 1 ELSE 0 END) AS new_joiners_month,
      SUM(CASE WHEN status IN ('Resigned','Terminated') AND (last_working_day LIKE ? OR notice_date LIKE ?) THEN 1 ELSE 0 END) AS exits_month
    FROM employees
  `).get(`${monthPrefix}%`, `${monthPrefix}%`, `${monthPrefix}%`);

  const latestRun = db.prepare(`SELECT * FROM payroll_runs WHERE status = 'Paid' ORDER BY month_key DESC LIMIT 1`).get();
  const assetStats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'Assigned' THEN 1 ELSE 0 END) AS assigned,
      SUM(CASE WHEN status = 'In Stock' THEN 1 ELSE 0 END) AS in_stock,
      SUM(CASE WHEN status = 'Under Repair' THEN 1 ELSE 0 END) AS under_repair,
      SUM(CASE WHEN warranty_end IS NOT NULL AND date(warranty_end) BETWEEN date('now') AND date('now', '+60 days') THEN 1 ELSE 0 END) AS warranties_expiring_60,
      SUM(CASE WHEN category_id = 1 AND date(purchase_date) <= date('now', '-3 years') THEN 1 ELSE 0 END) AS laptops_refresh_due
    FROM assets WHERE deleted_at IS NULL
  `).get();

  const pendingLeaves = db.prepare(`SELECT COUNT(*) AS cnt FROM leave_requests WHERE status = 'Pending'`).get().cnt;

  // Charts
  const headcountByDept = db.prepare(`
    SELECT d.name AS label, COUNT(e.id) AS value
    FROM departments d
    LEFT JOIN employees e ON e.department_id = d.id AND e.deleted_at IS NULL AND e.status IN ('Active','On Notice','On Leave')
    GROUP BY d.id ORDER BY value DESC
  `).all();

  const employmentTypes = db.prepare(`
    SELECT employment_type AS label, COUNT(*) AS value
    FROM employees WHERE deleted_at IS NULL GROUP BY employment_type
  `).all();

  const genderRatio = db.prepare(`
    SELECT gender AS label, COUNT(*) AS value
    FROM employees WHERE deleted_at IS NULL GROUP BY gender
  `).all();

  const payrollTrend = db.prepare(`
    SELECT month_label AS label, ROUND(total_net_paise / 100.0, 2) AS net_inr, ROUND(total_gross_paise / 100.0, 2) AS gross_inr
    FROM payroll_runs ORDER BY month_key ASC
  `).all();

  const assetStatusDist = db.prepare(`
    SELECT status AS label, COUNT(*) AS value FROM assets WHERE deleted_at IS NULL GROUP BY status
  `).all();

  const assetCategoryDist = db.prepare(`
    SELECT c.name AS label, COUNT(a.id) AS value
    FROM asset_categories c LEFT JOIN assets a ON a.category_id = c.id AND a.deleted_at IS NULL
    GROUP BY c.id ORDER BY value DESC
  `).all();

  const attendance30 = db.prepare(`
    SELECT att_date,
      SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN status = 'WFH' THEN 1 ELSE 0 END) AS wfh,
      SUM(CASE WHEN status IN ('Leave','Half-Day') THEN 1 ELSE 0 END) AS leave_half
    FROM attendance_records
    WHERE att_date >= date('now', '-30 days') AND status NOT IN ('Holiday','Weekend')
    GROUP BY att_date ORDER BY att_date ASC
  `).all();

  // Joiners vs Leavers 12 months synthetic + real from DB
  const joinersLeavers = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const mk = d.toISOString().slice(0, 7);
    const jCnt = db.prepare('SELECT COUNT(*) AS c FROM employees WHERE doj LIKE ?').get(`${mk}%`).c;
    const lCnt = db.prepare('SELECT COUNT(*) AS c FROM employees WHERE last_working_day LIKE ?').get(`${mk}%`).c;
    joinersLeavers.push({ label: mk, joiners: jCnt, leavers: lCnt });
  }

  // Birthdays & Work Anniversaries in next 30 days
  const allActive = db.prepare(`
    SELECT e.id, e.emp_code, e.display_name, e.dob, e.doj, e.avatar_color, d.name AS department_name, g.title AS designation_title
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    WHERE e.deleted_at IS NULL AND e.status IN ('Active','On Notice','On Leave')
  `).all();

  const now = new Date();
  const upcomingBirthdays = [];
  const upcomingAnniversaries = [];
  for (const e of allActive) {
    if (e.dob) {
      const [, bm, bd] = e.dob.split('-').map(Number);
      let nextB = new Date(now.getFullYear(), bm - 1, bd);
      if (nextB < new Date(now.getFullYear(), now.getMonth(), now.getDate())) nextB.setFullYear(now.getFullYear() + 1);
      const diffB = Math.round((nextB - now) / (1000 * 60 * 60 * 24));
      if (diffB >= 0 && diffB <= 30) upcomingBirthdays.push({ ...e, days_away: diffB, date_md: `${String(bd).padStart(2,'0')}-${String(bm).padStart(2,'0')}` });
    }
    if (e.doj) {
      const [jy, jm, jd] = e.doj.split('-').map(Number);
      const years = now.getFullYear() - jy;
      if (years >= 1) {
        let nextA = new Date(now.getFullYear(), jm - 1, jd);
        if (nextA < new Date(now.getFullYear(), now.getMonth(), now.getDate())) nextA.setFullYear(now.getFullYear() + 1);
        const diffA = Math.round((nextA - now) / (1000 * 60 * 60 * 24));
        if (diffA >= 0 && diffA <= 30) upcomingAnniversaries.push({ ...e, years, days_away: diffA });
      }
    }
  }
  upcomingBirthdays.sort((a, b) => a.days_away - b.days_away);
  upcomingAnniversaries.sort((a, b) => a.days_away - b.days_away);

  const pendingLeaveList = db.prepare(`
    SELECT lr.id, lr.from_date, lr.to_date, lr.days, lr.reason, lr.status,
           e.emp_code, e.display_name, e.avatar_color, lt.name AS leave_type, lt.color
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    JOIN leave_types lt ON lt.id = lr.leave_type_id
    WHERE lr.status = 'Pending'
    ORDER BY lr.from_date ASC LIMIT 8
  `).all();

  const unreturnedAssets = db.prepare(`
    SELECT a.id, a.asset_code, a.brand, a.model, a.serial_number,
           e.id AS emp_id, e.emp_code, e.display_name, e.status AS emp_status, e.last_working_day
    FROM assets a
    JOIN employees e ON e.id = a.current_employee_id
    WHERE a.status = 'Assigned' AND e.status IN ('Resigned', 'Terminated')
  `).all();

  const expiringCerts = db.prepare(`
    SELECT c.id, c.name, c.issuer, c.expiry_date, e.emp_code, e.display_name
    FROM employee_certifications c
    JOIN employees e ON e.id = c.employee_id
    WHERE c.expiry_date IS NOT NULL AND date(c.expiry_date) BETWEEN date('now') AND date('now', '+60 days')
    ORDER BY c.expiry_date ASC
  `).all();

  const recentActivity = db.prepare(`
    SELECT id, user_email, action, entity_type, entity_id, new_values, created_at
    FROM audit_logs ORDER BY id DESC LIMIT 10
  `).all();

  const announcements = db.prepare(`
    SELECT a.*, e.display_name AS author_name FROM announcements a
    LEFT JOIN employees e ON e.id = a.published_by
    ORDER BY a.pinned DESC, a.id DESC LIMIT 5
  `).all();

  // Role-specific widgets
  let roleSpecific = {};
  if (role === 'employee' && empId) {
    const myLeaves = db.prepare(`
      SELECT lt.name, lt.code, lt.color, lb.allocated, lb.used, lb.pending, lb.balance
      FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
      WHERE lb.employee_id = ? AND lb.year = ?
    `).all(empId, now.getFullYear());
    const myAssets = db.prepare(`
      SELECT a.id, a.asset_code, a.brand, a.model, a.serial_number, c.name AS category_name, a.config
      FROM assets a JOIN asset_categories c ON c.id = a.category_id
      WHERE a.current_employee_id = ? AND a.deleted_at IS NULL
    `).all(empId);
    const myAtt = db.prepare(`
      SELECT COUNT(*) AS days_logged, SUM(work_hours) AS total_hours, SUM(is_late) AS late_count
      FROM attendance_records WHERE employee_id = ? AND att_date LIKE ? AND status IN ('Present','WFH','Half-Day')
    `).get(empId, `${monthPrefix}%`);
    const myLatestPayslip = db.prepare(`
      SELECT p.*, r.month_label FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id
      WHERE p.employee_id = ? AND r.status = 'Paid' ORDER BY p.month_key DESC LIMIT 1
    `).get(empId);
    roleSpecific = { myLeaves, myAssets, myAttendance: myAtt, myLatestPayslip };
  } else if (role === 'manager' && empId) {
    const team = db.prepare(`
      SELECT id, emp_code, display_name, status, work_mode, avatar_color FROM employees
      WHERE reporting_manager_id = ? AND deleted_at IS NULL
    `).all(empId);
    const teamPendingLeaves = db.prepare(`
      SELECT lr.*, e.display_name, e.emp_code, lt.name AS leave_type
      FROM leave_requests lr
      JOIN employees e ON e.id = lr.employee_id
      JOIN leave_types lt ON lt.id = lr.leave_type_id
      WHERE e.reporting_manager_id = ? AND lr.status = 'Pending'
    `).all(empId);
    roleSpecific = { team, teamSize: team.length, teamPendingLeaves };
  } else if (role === 'it_admin') {
    const openTickets = db.prepare(`
      SELECT t.*, a.asset_code, a.brand, a.model FROM asset_tickets t
      JOIN assets a ON a.id = t.asset_id WHERE t.status IN ('Open','In Progress')
    `).all();
    const licensesSummary = db.prepare(`
      SELECT l.id, l.name, l.total_seats, l.renewal_date,
        (SELECT COUNT(*) FROM license_assignments la WHERE la.license_id = l.id AND la.status = 'Active') AS used_seats
      FROM software_licenses l
    `).all();
    roleSpecific = { openTickets, licensesSummary };
  }

  return ok(res, {
    role,
    kpis: {
      total_employees: empStats.total,
      active_employees: empStats.active,
      on_leave_today: empStats.on_leave,
      new_joiners_month: empStats.new_joiners_month,
      resignations_month: empStats.exits_month,
      monthly_payroll_inr: ['super_admin', 'hr'].includes(role) ? Math.round((latestRun?.total_net_paise || 0) / 100) : null,
      payroll_month_label: latestRun?.month_label || monthPrefix,
      assets_total: assetStats.total,
      assets_assigned: assetStats.assigned,
      assets_in_stock: assetStats.in_stock,
      assets_under_repair: assetStats.under_repair,
      warranties_expiring_60: assetStats.warranties_expiring_60,
      laptops_refresh_due: assetStats.laptops_refresh_due,
      pending_leaves: pendingLeaves,
    },
    charts: {
      headcountByDept,
      employmentTypes,
      genderRatio,
      joinersLeavers,
      payrollTrend: ['super_admin', 'hr'].includes(role) ? payrollTrend : [],
      assetStatusDist,
      assetCategoryDist,
      attendance30,
    },
    lists: {
      upcomingBirthdays: role === 'employee' ? [] : upcomingBirthdays,
      upcomingAnniversaries: role === 'employee' ? [] : upcomingAnniversaries,
      pendingLeaveList: role === 'employee' ? [] : pendingLeaveList,
      unreturnedAssets: role === 'employee' ? [] : unreturnedAssets,
      expiringCerts: role === 'employee' ? [] : expiringCerts,
      recentActivity: ['super_admin', 'hr'].includes(role) ? recentActivity : [],
      announcements,
    },
    roleSpecific,
  });
});

router.get('/org-chart', (req, res) => {
  if (req.user.role_name === 'employee') {
    return res.status(403).json({ success: false, data: null, message: 'Employees can only view their own profile', errors: null });
  }
  const db = getDb();
  const rows = db.prepare(`
    SELECT e.id, e.emp_code, e.display_name, e.reporting_manager_id, e.avatar_color, e.work_mode, e.status,
           d.name AS department_name, g.title AS designation_title, l.city
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    LEFT JOIN locations l ON l.id = e.location_id
    WHERE e.deleted_at IS NULL AND e.status NOT IN ('Terminated')
    ORDER BY e.id ASC
  `).all();

  const map = new Map(rows.map((r) => [r.id, { ...r, children: [] }]));
  const roots = [];
  for (const node of map.values()) {
    if (node.reporting_manager_id && map.has(node.reporting_manager_id)) {
      map.get(node.reporting_manager_id).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return ok(res, roots);
});

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return ok(res, { employees: [], assets: [], projects: [] });
  const db = getDb();
  const like = `%${q}%`;
  const employees = req.user.role_name === 'employee'
    ? db.prepare(`
        SELECT e.id, e.emp_code, e.display_name, e.work_email, d.name AS department_name, g.title AS designation_title
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations g ON g.id = e.designation_id
        WHERE e.id = ? AND (e.display_name LIKE ? OR e.emp_code LIKE ? OR e.work_email LIKE ?)
        LIMIT 1
      `).all(Number(req.user.employee_id || -1), like, like, like)
    : db.prepare(`
        SELECT e.id, e.emp_code, e.display_name, e.work_email, d.name AS department_name, g.title AS designation_title
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations g ON g.id = e.designation_id
        WHERE e.deleted_at IS NULL AND (e.display_name LIKE ? OR e.emp_code LIKE ? OR e.work_email LIKE ?)
        LIMIT 6
      `).all(like, like, like);

  const assets = db.prepare(`
    SELECT a.id, a.asset_code, a.brand, a.model, a.serial_number, a.status, c.name AS category_name
    FROM assets a LEFT JOIN asset_categories c ON c.id = a.category_id
    WHERE a.deleted_at IS NULL AND (a.asset_code LIKE ? OR a.brand LIKE ? OR a.model LIKE ? OR a.serial_number LIKE ?)
    LIMIT 6
  `).all(like, like, like, like);

  const projects = db.prepare(`
    SELECT id, code, name, client_name, status FROM projects
    WHERE name LIKE ? OR code LIKE ? OR client_name LIKE ? LIMIT 4
  `).all(like, like, like);

  return ok(res, { employees, assets, projects });
});

module.exports = router;
