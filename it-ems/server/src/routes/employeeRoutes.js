const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const Joi = require('joi');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole, canViewSalary, canViewStatutory } = require('../middlewares/rbac');
const { encryptField, decryptField } = require('../utils/crypto');
const { logAudit } = require('../services/auditService');
const { callPyBinary, getPyUrl } = require('../utils/pyClient');

const router = express.Router();
router.use(authenticate);

const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 10 * 1024 * 1024 },
});

function resolveEmployee(db, idOrCode) {
  if (/^\d+$/.test(String(idOrCode))) {
    return db.prepare(`
      SELECT e.*, d.name AS department_name, g.title AS designation_title,
             l.name AS location_name, l.city AS location_city,
             m.display_name AS manager_name, m.emp_code AS manager_code,
             s.name AS shift_name
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN designations g ON g.id = e.designation_id
      LEFT JOIN locations l ON l.id = e.location_id
      LEFT JOIN employees m ON m.id = e.reporting_manager_id
      LEFT JOIN shifts s ON s.id = e.shift_id
      WHERE e.id = ?
    `).get(Number(idOrCode));
  }
  return db.prepare(`
    SELECT e.*, d.name AS department_name, g.title AS designation_title,
           l.name AS location_name, l.city AS location_city,
           m.display_name AS manager_name, m.emp_code AS manager_code,
           s.name AS shift_name
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    LEFT JOIN locations l ON l.id = e.location_id
    LEFT JOIN employees m ON m.id = e.reporting_manager_id
    LEFT JOIN shifts s ON s.id = e.shift_id
    WHERE UPPER(e.emp_code) = UPPER(?)
  `).get(String(idOrCode));
}

function assertCanViewEmployee(req, res, emp) {
  const role = req.user.role_name;
  const selfId = Number(req.user.employee_id || -1);
  if (role === 'employee' && emp.id !== selfId) {
    fail(res, 'Access denied: employees can only view their own information.', 403);
    return false;
  }
  if (role === 'manager' && emp.id !== selfId && Number(emp.reporting_manager_id) !== selfId) {
    fail(res, 'Access denied: managers can only view their own profile and direct reports.', 403);
    return false;
  }
  return true;
}

router.get('/', (req, res) => {
  const db = getDb();
  const {
    search = '',
    department_id,
    designation_id,
    status,
    employment_type,
    work_mode,
    location_id,
    manager_id,
    doj_from,
    doj_to,
    include_archived,
    sort = 'emp_code',
    order = 'asc',
    page = 1,
    limit = 20,
  } = req.query;

  const where = [];
  const params = [];

  if (include_archived !== '1') {
    where.push('e.deleted_at IS NULL');
  }
  if (search) {
    const like = `%${search}%`;
    where.push(`(e.display_name LIKE ? OR e.emp_code LIKE ? OR e.work_email LIKE ? OR EXISTS (SELECT 1 FROM employee_skills sk WHERE sk.employee_id = e.id AND sk.skill_name LIKE ?))`);
    params.push(like, like, like, like);
  }
  if (department_id) { where.push('e.department_id = ?'); params.push(Number(department_id)); }
  if (designation_id) { where.push('e.designation_id = ?'); params.push(Number(designation_id)); }
  if (status) { where.push('e.status = ?'); params.push(status); }
  if (employment_type) { where.push('e.employment_type = ?'); params.push(employment_type); }
  if (work_mode) { where.push('e.work_mode = ?'); params.push(work_mode); }
  if (location_id) { where.push('e.location_id = ?'); params.push(Number(location_id)); }
  if (manager_id) { where.push('e.reporting_manager_id = ?'); params.push(Number(manager_id)); }
  if (doj_from) { where.push('e.doj >= ?'); params.push(doj_from); }
  if (doj_to) { where.push('e.doj <= ?'); params.push(doj_to); }

  if (req.user.role_name === 'employee') {
    where.push('e.id = ?');
    params.push(Number(req.user.employee_id || -1));
  } else if (req.user.role_name === 'manager') {
    where.push('(e.id = ? OR e.reporting_manager_id = ?)');
    params.push(Number(req.user.employee_id || -1), Number(req.user.employee_id || -1));
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const allowedSort = { emp_code: 'e.emp_code', display_name: 'e.display_name', doj: 'e.doj', status: 'e.status', department: 'd.name' };
  const sortCol = allowedSort[sort] || 'e.emp_code';
  const sortDir = String(order).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
  const offset = (pageNum - 1) * pageSize;

  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM employees e LEFT JOIN departments d ON d.id = e.department_id ${whereSql}`).get(...params).cnt;

  const rows = db.prepare(`
    SELECT e.id, e.emp_code, e.first_name, e.last_name, e.display_name, e.work_email, e.work_phone,
           e.personal_phone, e.doj, e.department_id, e.designation_id, e.job_level, e.employment_type,
           e.work_mode, e.location_id, e.reporting_manager_id, e.status, e.bench_status, e.avatar_color, e.deleted_at,
           d.name AS department_name, g.title AS designation_title, l.name AS location_name, l.city AS location_city,
           m.display_name AS manager_name,
           (SELECT a.brand || ' ' || a.model || ' (' || a.asset_code || ')' FROM assets a WHERE a.current_employee_id = e.id AND a.category_id = 1 AND a.deleted_at IS NULL LIMIT 1) AS primary_laptop,
           (SELECT GROUP_CONCAT(sk.skill_name, ', ') FROM (SELECT skill_name FROM employee_skills WHERE employee_id = e.id LIMIT 4) sk) AS top_skills
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    LEFT JOIN locations l ON l.id = e.location_id
    LEFT JOIN employees m ON m.id = e.reporting_manager_id
    ${whereSql}
    ORDER BY ${sortCol} ${sortDir}
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return ok(res, rows, 'Employees fetched', 200, {
    page: pageNum,
    limit: pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  });
});

router.get('/export', async (req, res, next) => {
  try {
    const db = getDb();
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const rows = db.prepare(`
      SELECT e.emp_code, e.display_name, e.work_email, e.work_phone, d.name AS department,
             g.title AS designation, e.employment_type, e.work_mode, l.city AS location, e.doj, e.status
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN designations g ON g.id = e.designation_id
      LEFT JOIN locations l ON l.id = e.location_id
      WHERE e.deleted_at IS NULL
      ORDER BY e.emp_code
    `).all();
    const cols = ['emp_code', 'display_name', 'work_email', 'work_phone', 'department', 'designation', 'employment_type', 'work_mode', 'location', 'doj', 'status'];
    const { buffer, contentType, disposition } = await callPyBinary('/py/report-excel', {
      title: 'Employee Directory',
      format,
      columns: cols,
      rows,
    });
    res.setHeader('Content-Type', contentType);
    if (disposition) res.setHeader('Content-Disposition', disposition);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.post('/import', requireRole('super_admin', 'hr'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return fail(res, 'CSV or Excel file is required', 400);
    const fileBuf = fs.readFileSync(req.file.path);
    const form = new FormData();
    form.append('file', new Blob([fileBuf]), req.file.originalname || 'import.csv');
    const pyRes = await fetch(`${getPyUrl()}/py/import-validate`, { method: 'POST', body: form });
    if (!pyRes.ok) return fail(res, 'Python import validation failed', 503);
    const result = await pyRes.json();
    fs.unlink(req.file.path, () => {});
    return ok(res, result, 'Import file validated');
  } catch (err) {
    next(err);
  }
});

router.post('/bulk-status', requireRole('super_admin', 'hr'), (req, res) => {
  const { ids, status } = req.body || {};
  if (!Array.isArray(ids) || !ids.length || !status) return fail(res, 'ids array and status are required', 400);
  const db = getDb();
  const stmt = db.prepare('UPDATE employees SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
  db.transaction(() => {
    for (const id of ids) stmt.run(status, Number(id));
  })();
  logAudit({ user: req.user, action: 'BULK_STATUS_UPDATE', entityType: 'employee', newValues: { ids, status }, ip: req.ip });
  return ok(res, { updated: ids.length }, 'Bulk status updated');
});

router.post('/', requireRole('super_admin', 'hr'), (req, res) => {
  const schema = Joi.object({
    first_name: Joi.string().min(1).max(80).required(),
    middle_name: Joi.string().allow('', null),
    last_name: Joi.string().min(1).max(80).required(),
    dob: Joi.string().isoDate().required(),
    gender: Joi.string().valid('Male', 'Female', 'Other').required(),
    marital_status: Joi.string().default('Single'),
    blood_group: Joi.string().allow('', null),
    personal_email: Joi.string().email().allow('', null),
    personal_phone: Joi.string().pattern(/^(\+91[\s-]?)?[6-9]\d{9}$/).allow('', null),
    work_email: Joi.string().email().required(),
    work_phone: Joi.string().allow('', null),
    doj: Joi.string().isoDate().required(),
    department_id: Joi.number().integer().required(),
    designation_id: Joi.number().integer().required(),
    job_level: Joi.string().default('L3'),
    employment_type: Joi.string().default('Full-time'),
    work_mode: Joi.string().default('Hybrid'),
    location_id: Joi.number().integer().default(1),
    reporting_manager_id: Joi.number().integer().allow(null),
    annual_ctc_inr: Joi.number().min(0).default(800000),
    pan: Joi.string().pattern(/^[A-Z]{5}[0-9]{4}[A-Z]$/).allow('', null),
    aadhaar: Joi.string().pattern(/^\d{12}$/).allow('', null),
  }).unknown(true);

  const { error, value } = schema.validate(req.body);
  if (error) return fail(res, error.details[0].message, 400);

  // Age >= 18 and doj <= today + 90 days
  const ageYears = (Date.now() - new Date(value.dob).getTime()) / (365.25 * 24 * 3600 * 1000);
  if (ageYears < 18) return fail(res, 'Employee must be at least 18 years old', 400);
  const maxDoj = new Date(Date.now() + 90 * 24 * 3600 * 1000);
  if (new Date(value.doj) > maxDoj) return fail(res, 'Joining date cannot be more than 90 days in the future', 400);

  const db = getDb();
  const dupEmail = db.prepare('SELECT id FROM employees WHERE LOWER(work_email) = LOWER(?)').get(value.work_email);
  if (dupEmail) return fail(res, 'Work email already exists', 409);

  const maxId = db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM employees').get().m;
  const empCode = `EMP-${String(maxId + 1).padStart(4, '0')}`;
  const displayName = `${value.first_name} ${value.last_name}`.trim();
  const pwHash = bcrypt.hashSync('Welcome@123', 8);

  const created = db.transaction(() => {
    const r = db.prepare(`
      INSERT INTO employees (
        emp_code, first_name, middle_name, last_name, display_name, dob, gender, marital_status, blood_group,
        personal_email, personal_phone, work_email, work_phone, doj, department_id, designation_id, job_level,
        employment_type, work_mode, location_id, reporting_manager_id, hr_partner_id, status, shift_id, bench_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4, 'Active', 1, 'On Project')
    `).run(
      empCode, value.first_name, value.middle_name || null, value.last_name, displayName, value.dob, value.gender,
      value.marital_status, value.blood_group || 'O+', value.personal_email || null, value.personal_phone || null,
      value.work_email, value.work_phone || null, value.doj, value.department_id, value.designation_id, value.job_level,
      value.employment_type, value.work_mode, value.location_id, value.reporting_manager_id || 3
    );
    const empId = r.lastInsertRowid;

    db.prepare('INSERT INTO users (email, password_hash, role_id, employee_id, is_active, must_change_password) VALUES (?, ?, 5, ?, 1, 1)').run(
      value.work_email, pwHash, empId
    );

    if (value.pan || value.aadhaar) {
      db.prepare('INSERT INTO employee_statutory_ids (employee_id, pan_enc, pan_masked, aadhaar_enc, aadhaar_masked) VALUES (?, ?, ?, ?, ?)').run(
        empId,
        encryptField(value.pan || ''), value.pan ? `XXXXX${value.pan.slice(5)}` : null,
        encryptField(value.aadhaar || ''), value.aadhaar ? `XXXX-XXXX-${value.aadhaar.slice(-4)}` : null
      );
    }

    // Create default salary structure
    const annualPaise = Math.round(value.annual_ctc_inr * 100);
    const monthlyGross = Math.round((annualPaise * 0.90) / 12);
    const basic = Math.round(monthlyGross * 0.45);
    const hra = Math.round(basic * 0.40);
    const special = monthlyGross - basic - hra;
    const pf = Math.min(Math.round(basic * 0.12), 180000);
    const pt = 20000;
    const monthlyNet = monthlyGross - pf - pt;
    const sRes = db.prepare(`
      INSERT INTO salary_structures (employee_id, effective_from, annual_ctc_paise, monthly_gross_paise, monthly_net_paise, is_current)
      VALUES (?, ?, ?, ?, ?, 1)
    `).run(empId, value.doj, annualPaise, monthlyGross, monthlyNet);
    const sid = sRes.lastInsertRowid;
    const insComp = db.prepare('INSERT INTO salary_components (structure_id, name, component_type, monthly_amount_paise, annual_amount_paise) VALUES (?, ?, ?, ?, ?)');
    insComp.run(sid, 'Basic Salary', 'Earning', basic, basic * 12);
    insComp.run(sid, 'House Rent Allowance (HRA)', 'Earning', hra, hra * 12);
    insComp.run(sid, 'Special Allowance', 'Earning', special, special * 12);
    insComp.run(sid, 'Provident Fund (Employee)', 'Deduction', pf, pf * 12);
    insComp.run(sid, 'Professional Tax (PT)', 'Deduction', pt, pt * 12);

    // Leave balances for current year
    const ltypes = db.prepare('SELECT id, annual_quota FROM leave_types').all();
    const yr = new Date().getFullYear();
    const insLB = db.prepare('INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending, balance) VALUES (?, ?, ?, ?, 0, 0, ?)');
    for (const lt of ltypes) insLB.run(empId, lt.id, yr, lt.annual_quota, lt.annual_quota);

    // Auto-create onboarding tasks
    const tmpls = db.prepare('SELECT * FROM onboarding_templates ORDER BY sort_order ASC').all();
    const insOT = db.prepare('INSERT INTO onboarding_tasks (employee_id, task_title, owner_role, due_date, is_completed) VALUES (?, ?, ?, ?, 0)');
    for (const t of tmpls) {
      const due = new Date(new Date(value.doj).getTime() + t.due_days_offset * 86400000).toISOString().slice(0, 10);
      insOT.run(empId, t.task_title, t.owner_role, due);
    }

    return empId;
  })();

  logAudit({ user: req.user, action: 'CREATE', entityType: 'employee', entityId: created, newValues: { emp_code: empCode, display_name: displayName }, ip: req.ip });
  return ok(res, resolveEmployee(db, created), 'Employee created successfully', 201);
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;

  const eid = emp.id;
  const isItAdmin = req.user.role_name === 'it_admin';
  const isSelf = Number(req.user.employee_id) === eid;
  const allowSalary = canViewSalary(req.user, eid);
  const allowStatutory = canViewStatutory(req.user, eid);

  const addresses = isItAdmin ? [] : db.prepare('SELECT * FROM employee_addresses WHERE employee_id = ?').all(eid);
  const emergencyContacts = isItAdmin ? [] : db.prepare('SELECT * FROM emergency_contacts WHERE employee_id = ?').all(eid);
  const dependents = isItAdmin ? [] : db.prepare('SELECT * FROM dependents WHERE employee_id = ?').all(eid);
  const education = db.prepare('SELECT * FROM employee_education WHERE employee_id = ?').all(eid);
  const experience = db.prepare('SELECT * FROM employee_experience WHERE employee_id = ?').all(eid);
  const skills = db.prepare('SELECT * FROM employee_skills WHERE employee_id = ? ORDER BY is_primary DESC, years_exp DESC').all(eid);
  const certifications = db.prepare('SELECT * FROM employee_certifications WHERE employee_id = ?').all(eid);
  const projects = db.prepare(`
    SELECT pa.*, p.code AS project_code, p.name AS project_name, p.client_name, p.tech_stack
    FROM project_allocations pa JOIN projects p ON p.id = pa.project_id
    WHERE pa.employee_id = ?
  `).all(eid);

  const assets = db.prepare(`
    SELECT a.*, c.name AS category_name, aa.issued_at, aa.issue_condition, aa.accessories_issued, aa.purpose
    FROM assets a
    JOIN asset_categories c ON c.id = a.category_id
    LEFT JOIN asset_assignments aa ON aa.asset_id = a.id AND aa.employee_id = ? AND aa.returned_at IS NULL
    WHERE a.current_employee_id = ? AND a.deleted_at IS NULL
  `).all(eid, eid);

  const assetHistory = db.prepare(`
    SELECT aa.*, a.asset_code, a.brand, a.model, c.name AS category_name
    FROM asset_assignments aa
    JOIN assets a ON a.id = aa.asset_id
    JOIN asset_categories c ON c.id = a.category_id
    WHERE aa.employee_id = ?
    ORDER BY aa.issued_at DESC
  `).all(eid);

  const licenses = db.prepare(`
    SELECT l.id, l.name, l.vendor, l.license_type, l.renewal_date, la.assigned_at, la.status
    FROM license_assignments la JOIN software_licenses l ON l.id = la.license_id
    WHERE la.employee_id = ?
  `).all(eid);

  const systemAccess = db.prepare('SELECT * FROM system_access WHERE employee_id = ?').all(eid);
  const documents = isItAdmin ? [] : db.prepare('SELECT * FROM employee_documents WHERE employee_id = ? AND deleted_at IS NULL').all(eid);

  const leaveBalances = db.prepare(`
    SELECT lb.*, lt.name AS leave_type, lt.code, lt.color
    FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
    WHERE lb.employee_id = ? AND lb.year = ?
  `).all(eid, new Date().getFullYear());

  const recentLeaves = db.prepare(`
    SELECT lr.*, lt.name AS leave_type, lt.color
    FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
    WHERE lr.employee_id = ? ORDER BY lr.created_at DESC LIMIT 15
  `).all(eid);

  const recentAttendance = db.prepare(`
    SELECT * FROM attendance_records WHERE employee_id = ? ORDER BY att_date DESC LIMIT 30
  `).all(eid);

  const reviews = db.prepare(`
    SELECT pr.*, pc.name AS cycle_name, rv.display_name AS reviewer_name
    FROM performance_reviews pr
    JOIN performance_cycles pc ON pc.id = pr.cycle_id
    LEFT JOIN employees rv ON rv.id = pr.reviewer_id
    WHERE pr.employee_id = ?
  `).all(eid);

  let salary = null;
  let bank = null;
  let statutory = null;
  let payslips = [];
  let revisions = [];
  if (allowSalary) {
    const struct = db.prepare('SELECT * FROM salary_structures WHERE employee_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1').get(eid);
    const comps = struct ? db.prepare('SELECT * FROM salary_components WHERE structure_id = ?').all(struct.id) : [];
    salary = struct ? { ...struct, components: comps } : null;
    bank = db.prepare('SELECT id, employee_id, account_holder, bank_name, account_masked, ifsc_code, branch_name FROM bank_accounts WHERE employee_id = ?').get(eid);
    revisions = db.prepare('SELECT * FROM salary_revisions WHERE employee_id = ? ORDER BY effective_date DESC').all(eid);
    payslips = db.prepare(`
      SELECT p.*, r.month_label FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id
      WHERE p.employee_id = ? ORDER BY p.month_key DESC
    `).all(eid);
  }
  if (allowStatutory) {
    statutory = db.prepare('SELECT id, employee_id, pan_masked, aadhaar_masked, uan, esi_number, passport_masked, passport_expiry FROM employee_statutory_ids WHERE employee_id = ?').get(eid);
  }

  const audit = ['super_admin', 'hr'].includes(req.user.role_name)
    ? db.prepare(`SELECT * FROM audit_logs WHERE (entity_type = 'employee' AND entity_id = ?) OR user_id = ? ORDER BY id DESC LIMIT 30`).all(String(eid), eid)
    : [];

  // Strip sensitive personal fields for IT Admin
  const safeEmp = isItAdmin
    ? {
        id: emp.id, emp_code: emp.emp_code, display_name: emp.display_name, first_name: emp.first_name, last_name: emp.last_name,
        work_email: emp.work_email, work_phone: emp.work_phone, department_id: emp.department_id, department_name: emp.department_name,
        designation_title: emp.designation_title, location_name: emp.location_name, work_mode: emp.work_mode, status: emp.status,
        doj: emp.doj, avatar_color: emp.avatar_color, desk_number: emp.desk_number, manager_name: emp.manager_name,
      }
    : emp;

  return ok(res, {
    employee: safeEmp,
    is_self: isSelf,
    can_view_salary: allowSalary,
    can_view_statutory: allowStatutory,
    addresses,
    emergencyContacts,
    dependents,
    education,
    experience,
    skills,
    certifications,
    projects,
    assets,
    assetHistory,
    licenses,
    systemAccess,
    documents,
    leaveBalances,
    recentLeaves,
    recentAttendance,
    reviews,
    salary,
    revisions,
    bank,
    statutory,
    payslips,
    audit,
  });
});

router.put('/:id', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);

  const isSelf = Number(req.user.employee_id) === emp.id;
  const allowedHr = [
    'personal_phone', 'personal_email', 'bio', 'marital_status', 'blood_group',
    'first_name', 'last_name', 'display_name', 'work_phone', 'department_id',
    'designation_id', 'job_level', 'employment_type', 'work_mode', 'location_id', 'desk_number',
    'reporting_manager_id', 'status', 'bench_status', 'notice_date', 'last_working_day',
  ];

  const diffMap = {};
  const updates = [];
  const params = [];
  const oldSnap = {};
  const newSnap = {};

  for (const key of allowedHr) {
    if (req.body[key] !== undefined && String(req.body[key] ?? '') !== String(emp[key] ?? '')) {
      diffMap[key] = {
        label: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        old_value: emp[key] ?? '',
        new_value: req.body[key],
      };
      updates.push(`${key} = ?`);
      params.push(req.body[key]);
      oldSnap[key] = emp[key];
      newSnap[key] = req.body[key];
    }
  }

  if (!Object.keys(diffMap).length) {
    return ok(res, emp, 'No changes detected');
  }

  // Self-edits apply immediately; edits to any other employee require that employee's confirmation popup!
  if (!isSelf) {
    const targetUser = db.prepare('SELECT id FROM users WHERE employee_id = ? AND deleted_at IS NULL').get(emp.id);
    if (targetUser) {
      const crId = db.transaction(() => {
        const ins = db.prepare(`
          INSERT INTO employee_change_requests (
            employee_id, request_type, requested_by_user_id, requested_by_role, requested_by_name,
            approver_role, approver_user_id, changes_json, status
          ) VALUES (?, 'UPDATE', ?, ?, ?, 'employee', ?, ?, 'Pending')
        `).run(
          emp.id, req.user.id, req.user.role_name, req.user.display_name || req.user.email,
          targetUser.id, JSON.stringify(diffMap)
        );
        const summary = Object.values(diffMap).map((d) => `${d.label}: "${d.old_value}" -> "${d.new_value}"`).join(', ');
        db.prepare(`
          INSERT INTO notifications (user_id, title, message, notif_type, link)
          VALUES (?, ?, ?, 'warning', ?)
        `).run(
          targetUser.id,
          'Confirmation Required: Profile Update',
          `${req.user.display_name || req.user.email} (${req.user.role_display_name}) proposed changes (${summary}). Please review and confirm.`,
          `#/employees/${emp.emp_code}`
        );
        return ins.lastInsertRowid;
      })();

      logAudit({
        user: req.user,
        action: 'REQUEST_EMPLOYEE_UPDATE',
        entityType: 'employee',
        entityId: emp.id,
        oldValues: oldSnap,
        newValues: { changeRequestId: crId, proposed: newSnap },
        ip: req.ip,
      });

      return res.status(202).json({
        success: true,
        data: { pendingConfirmation: true, changeRequestId: crId, changes: diffMap, employee: emp },
        message: `Confirmation popup sent to ${emp.display_name}. Changes will apply once the employee agrees.`,
        errors: null,
      });
    }
  }

  updates.push('updated_at = CURRENT_TIMESTAMP');
  params.push(emp.id);
  db.prepare(`UPDATE employees SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  logAudit({ user: req.user, action: 'UPDATE', entityType: 'employee', entityId: emp.id, oldValues: oldSnap, newValues: newSnap, ip: req.ip });
  return ok(res, resolveEmployee(db, emp.id), 'Employee updated');
});

router.delete('/:id', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (emp.deleted_at) return fail(res, 'Employee is already archived', 400);

  // Deleting an employee requires BOTH HR and Super Admin to agree (NO confirmation sent to employee)
  const requesterRole = req.user.role_name;
  const counterRole = requesterRole === 'hr' ? 'super_admin' : 'hr';

  // Prevent duplicate pending delete request for same employee
  const existing = db.prepare("SELECT id FROM employee_change_requests WHERE employee_id = ? AND request_type = 'DELETE' AND status = 'Pending'").get(emp.id);
  if (existing) {
    return fail(res, `A deletion approval request (#${existing.id}) for ${emp.display_name} is already pending ${counterRole.toUpperCase()} confirmation.`, 409);
  }

  const crId = db.transaction(() => {
    const payload = {
      employee_code: { label: 'Employee Code', old_value: emp.emp_code, new_value: 'ARCHIVED / DELETED' },
      employee_name: { label: 'Employee Name', old_value: emp.display_name, new_value: 'Delete from active system' },
      department: { label: 'Department', old_value: emp.department_name || '-', new_value: '-' },
      designation: { label: 'Designation', old_value: emp.designation_title || '-', new_value: '-' },
    };
    const ins = db.prepare(`
      INSERT INTO employee_change_requests (
        employee_id, request_type, requested_by_user_id, requested_by_role, requested_by_name,
        approver_role, approver_user_id, changes_json, status
      ) VALUES (?, 'DELETE', ?, ?, ?, ?, NULL, ?, 'Pending')
    `).run(
      emp.id, req.user.id, requesterRole, req.user.display_name || req.user.email,
      counterRole, JSON.stringify(payload)
    );

    const approvers = db.prepare(`
      SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.name = ? AND u.is_active = 1 AND u.deleted_at IS NULL
    `).all(counterRole);
    const insNotif = db.prepare("INSERT INTO notifications (user_id, title, message, notif_type, link) VALUES (?, ?, ?, 'alert', '#/employees')");
    for (const ap of approvers) {
      insNotif.run(
        ap.id,
        `Approval Required: Delete Employee ${emp.emp_code}`,
        `${req.user.display_name || req.user.email} (${req.user.role_display_name}) requested deletion of ${emp.display_name}. Both HR and Super Admin must agree.`
      );
    }
    return ins.lastInsertRowid;
  })();

  logAudit({
    user: req.user,
    action: 'REQUEST_EMPLOYEE_DELETE',
    entityType: 'employee',
    entityId: emp.id,
    newValues: { changeRequestId: crId, awaitingRole: counterRole },
    ip: req.ip,
  });

  return res.status(202).json({
    success: true,
    data: { pendingConfirmation: true, changeRequestId: crId, awaitingRole: counterRole },
    message: `Deletion request sent to ${counterRole === 'super_admin' ? 'Super Admin' : 'HR Manager'} for approval. Both HR and Super Admin must agree.`,
    errors: null,
  });
});

router.post('/:id/restore', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  db.prepare('UPDATE employees SET deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(emp.id);
  logAudit({ user: req.user, action: 'RESTORE', entityType: 'employee', entityId: emp.id, ip: req.ip });
  return ok(res, resolveEmployee(db, emp.id), 'Employee restored');
});

router.get('/:id/statutory', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!canViewStatutory(req.user, emp.id)) return fail(res, 'Not authorized to view statutory IDs', 403);

  const row = db.prepare('SELECT * FROM employee_statutory_ids WHERE employee_id = ?').get(emp.id);
  if (!row) return ok(res, null);

  const reveal = req.query.reveal === '1';
  if (reveal) {
    logAudit({ user: req.user, action: 'VIEW_SENSITIVE', entityType: 'employee_statutory_ids', entityId: emp.id, newValues: { revealed: true }, ip: req.ip });
    return ok(res, {
      pan: decryptField(row.pan_enc),
      aadhaar: decryptField(row.aadhaar_enc),
      uan: row.uan,
      esi_number: row.esi_number,
      passport_number: decryptField(row.passport_number_enc),
      passport_expiry: row.passport_expiry,
    });
  }
  return ok(res, {
    pan_masked: row.pan_masked,
    aadhaar_masked: row.aadhaar_masked,
    uan: row.uan,
    esi_number: row.esi_number,
    passport_masked: row.passport_masked,
    passport_expiry: row.passport_expiry,
  });
});

router.get('/:id/salary', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!canViewSalary(req.user, emp.id)) return fail(res, 'Access denied to salary details', 403);
  const struct = db.prepare('SELECT * FROM salary_structures WHERE employee_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1').get(emp.id);
  const comps = struct ? db.prepare('SELECT * FROM salary_components WHERE structure_id = ?').all(struct.id) : [];
  const revisions = db.prepare('SELECT * FROM salary_revisions WHERE employee_id = ? ORDER BY effective_date DESC').all(emp.id);
  return ok(res, { structure: struct, components: comps, revisions });
});

router.put('/:id/salary', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  const { annual_ctc_inr, reason = 'Salary Revision', effective_date } = req.body || {};
  if (!annual_ctc_inr || Number(annual_ctc_inr) <= 0) return fail(res, 'Valid annual_ctc_inr required', 400);

  const cur = db.prepare('SELECT * FROM salary_structures WHERE employee_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1').get(emp.id);
  const oldCtc = cur ? cur.annual_ctc_paise : 0;
  const newCtc = Math.round(Number(annual_ctc_inr) * 100);
  const eff = effective_date || new Date().toISOString().slice(0, 10);
  const hikePct = oldCtc ? Number((((newCtc - oldCtc) / oldCtc) * 100).toFixed(1)) : 0;
  const isSelf = Number(req.user.employee_id) === emp.id;

  if (!isSelf) {
    const targetUser = db.prepare('SELECT id FROM users WHERE employee_id = ? AND deleted_at IS NULL').get(emp.id);
    if (targetUser) {
      const changesPayload = {
        annual_ctc: {
          label: 'Annual CTC (INR)',
          old_value: `₹${Math.round(oldCtc / 100).toLocaleString('en-IN')}`,
          new_value: `₹${Math.round(newCtc / 100).toLocaleString('en-IN')} (${hikePct >= 0 ? '+' : ''}${hikePct}%)`,
        },
        reason: { label: 'Revision Reason', old_value: '-', new_value: reason },
        payload: { annual_ctc_inr: Number(annual_ctc_inr), reason, effective_date: eff },
      };
      const crId = db.transaction(() => {
        const ins = db.prepare(`
          INSERT INTO employee_change_requests (
            employee_id, request_type, requested_by_user_id, requested_by_role, requested_by_name,
            approver_role, approver_user_id, changes_json, status
          ) VALUES (?, 'SALARY_UPDATE', ?, ?, ?, 'employee', ?, ?, 'Pending')
        `).run(emp.id, req.user.id, req.user.role_name, req.user.display_name || req.user.email, targetUser.id, JSON.stringify(changesPayload));
        db.prepare("INSERT INTO notifications (user_id, title, message, notif_type, link) VALUES (?, ?, ?, 'warning', ?)").run(
          targetUser.id,
          'Confirmation Required: Salary Revision',
          `${req.user.display_name || req.user.email} proposed a CTC revision to ₹${Number(annual_ctc_inr).toLocaleString('en-IN')}. Please review and confirm.`,
          `#/employees/${emp.emp_code}`
        );
        return ins.lastInsertRowid;
      })();
      logAudit({ user: req.user, action: 'REQUEST_SALARY_REVISION', entityType: 'employee', entityId: emp.id, newValues: { changeRequestId: crId, newCtc }, ip: req.ip });
      return res.status(202).json({
        success: true,
        data: { pendingConfirmation: true, changeRequestId: crId },
        message: `Salary revision confirmation popup sent to ${emp.display_name}.`,
        errors: null,
      });
    }
  }

  db.transaction(() => {
    db.prepare('UPDATE salary_structures SET is_current = 0 WHERE employee_id = ?').run(emp.id);
    const monthlyGross = Math.round((newCtc * 0.90) / 12);
    const basic = Math.round(monthlyGross * 0.45);
    const hra = Math.round(basic * 0.40);
    const special = monthlyGross - basic - hra;
    const pf = Math.min(Math.round(basic * 0.12), 180000);
    const pt = 20000;
    const net = monthlyGross - pf - pt;
    const r = db.prepare('INSERT INTO salary_structures (employee_id, effective_from, annual_ctc_paise, monthly_gross_paise, monthly_net_paise, is_current) VALUES (?, ?, ?, ?, ?, 1)').run(emp.id, eff, newCtc, monthlyGross, net);
    const insC = db.prepare('INSERT INTO salary_components (structure_id, name, component_type, monthly_amount_paise, annual_amount_paise) VALUES (?, ?, ?, ?, ?)');
    insC.run(r.lastInsertRowid, 'Basic Salary', 'Earning', basic, basic * 12);
    insC.run(r.lastInsertRowid, 'House Rent Allowance (HRA)', 'Earning', hra, hra * 12);
    insC.run(r.lastInsertRowid, 'Special Allowance', 'Earning', special, special * 12);
    insC.run(r.lastInsertRowid, 'Provident Fund (Employee)', 'Deduction', pf, pf * 12);
    insC.run(r.lastInsertRowid, 'Professional Tax (PT)', 'Deduction', pt, pt * 12);
    db.prepare('INSERT INTO salary_revisions (employee_id, effective_date, old_ctc_paise, new_ctc_paise, hike_pct, reason, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      emp.id, eff, oldCtc, newCtc, hikePct, reason, req.user.employee_id || 1
    );
  })();
  logAudit({ user: req.user, action: 'SALARY_REVISION', entityType: 'employee', entityId: emp.id, oldValues: { ctc_paise: oldCtc }, newValues: { ctc_paise: newCtc, hikePct }, ip: req.ip });
  return ok(res, null, 'Salary revised successfully');
});

router.post('/:id/skills', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;
  if (!['super_admin', 'hr'].includes(req.user.role_name) && emp.id !== req.user.employee_id) {
    return fail(res, 'Not authorized to modify this employee skills', 403);
  }
  const { skill_name, category = 'Technical', proficiency = 'Intermediate', years_exp = 1 } = req.body || {};
  if (!skill_name) return fail(res, 'skill_name required', 400);
  const r = db.prepare('INSERT INTO employee_skills (employee_id, skill_name, category, proficiency, years_exp, is_primary) VALUES (?, ?, ?, ?, ?, 0)').run(
    emp.id, skill_name, category, proficiency, Number(years_exp)
  );
  return ok(res, { id: r.lastInsertRowid }, 'Skill added', 201);
});

router.get('/:id/documents', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;
  const docs = db.prepare('SELECT * FROM employee_documents WHERE employee_id = ? AND deleted_at IS NULL ORDER BY id DESC').all(emp.id);
  return ok(res, docs);
});

router.post('/:id/documents', upload.single('file'), (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;
  if (!['super_admin', 'hr'].includes(req.user.role_name) && emp.id !== req.user.employee_id) {
    return fail(res, 'Not authorized to upload documents for another employee', 403);
  }
  if (!req.file) return fail(res, 'Document file required', 400);
  const docType = req.body.doc_type || 'Other';
  const title = req.body.title || req.file.originalname;
  const r = db.prepare(`
    INSERT INTO employee_documents (employee_id, doc_type, title, file_path, file_name, mime_type, file_size, uploaded_by, expiry_date, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(emp.id, docType, title, req.file.path, req.file.originalname, req.file.mimetype, req.file.size, req.user.id, req.body.expiry_date || null);
  logAudit({ user: req.user, action: 'UPLOAD_DOCUMENT', entityType: 'employee_document', entityId: r.lastInsertRowid, newValues: { title, docType }, ip: req.ip });
  return ok(res, { id: r.lastInsertRowid }, 'Document uploaded', 201);
});

router.patch('/:id/documents/:docId/verify', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE employee_documents SET is_verified = 1, verified_by = ? WHERE id = ?').run(req.user.id, Number(req.params.docId));
  return ok(res, null, 'Document verified');
});

router.delete('/:id/documents/:docId', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE employee_documents SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?').run(Number(req.params.docId));
  return ok(res, null, 'Document deleted');
});

router.get('/:id/documents/:docId/download', async (req, res, next) => {
  try {
    const db = getDb();
    const doc = db.prepare(`
      SELECT d.*, e.display_name, e.emp_code, e.manager_id FROM employee_documents d
      JOIN employees e ON e.id = d.employee_id WHERE d.id = ? AND d.deleted_at IS NULL
    `).get(Number(req.params.docId));
    if (!doc) return fail(res, 'Document not found', 404);
    const emp = resolveEmployee(db, doc.employee_id);
    if (emp && !assertCanViewEmployee(req, res, emp)) return;

    if (doc.file_path && !doc.file_path.startsWith('generated://') && fs.existsSync(doc.file_path)) {
      return res.download(doc.file_path, doc.file_name);
    }
    const { buffer } = await callPyBinary('/py/placeholder-doc-pdf', {
      title: doc.title,
      emp_name: doc.display_name,
      emp_code: doc.emp_code,
      doc_type: doc.doc_type,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.file_name}"`);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const emp = resolveEmployee(db, req.params.id);
    if (!emp) return fail(res, 'Employee not found', 404);
    if (!assertCanViewEmployee(req, res, emp)) return;
    const skills = db.prepare('SELECT * FROM employee_skills WHERE employee_id = ?').all(emp.id);
    const assets = db.prepare(`
      SELECT a.*, c.name AS category_name, aa.issued_at
      FROM assets a JOIN asset_categories c ON c.id = a.category_id
      LEFT JOIN asset_assignments aa ON aa.asset_id = a.id AND aa.employee_id = ? AND aa.returned_at IS NULL
      WHERE a.current_employee_id = ? AND a.deleted_at IS NULL
    `).all(emp.id, emp.id);
    const { buffer, contentType, disposition } = await callPyBinary('/py/employee-profile-pdf', {
      employee: emp,
      skills,
      assets,
    });
    res.setHeader('Content-Type', contentType);
    if (disposition) res.setHeader('Content-Disposition', disposition);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/letter/:type', requireRole('super_admin', 'hr'), async (req, res, next) => {
  try {
    const db = getDb();
    const emp = resolveEmployee(db, req.params.id);
    if (!emp) return fail(res, 'Employee not found', 404);
    const struct = db.prepare('SELECT annual_ctc_paise FROM salary_structures WHERE employee_id = ? AND is_current = 1').get(emp.id);
    const { buffer, contentType, disposition } = await callPyBinary('/py/letter', {
      letter_type: req.params.type,
      employee: emp,
      annual_ctc_paise: struct?.annual_ctc_paise || 120000000,
    });
    res.setHeader('Content-Type', contentType);
    if (disposition) res.setHeader('Content-Disposition', disposition);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/assets', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;
  const current = db.prepare(`
    SELECT a.*, c.name AS category_name, aa.issued_at FROM assets a
    JOIN asset_categories c ON c.id = a.category_id
    LEFT JOIN asset_assignments aa ON aa.asset_id = a.id AND aa.employee_id = ? AND aa.returned_at IS NULL
    WHERE a.current_employee_id = ? AND a.deleted_at IS NULL
  `).all(emp.id, emp.id);
  const history = db.prepare(`
    SELECT aa.*, a.asset_code, a.brand, a.model FROM asset_assignments aa
    JOIN assets a ON a.id = aa.asset_id WHERE aa.employee_id = ? ORDER BY aa.issued_at DESC
  `).all(emp.id);
  return ok(res, { current, history });
});

router.get('/:id/attendance', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;
  const rows = db.prepare('SELECT * FROM attendance_records WHERE employee_id = ? ORDER BY att_date DESC LIMIT 90').all(emp.id);
  return ok(res, rows);
});

router.get('/:id/leaves', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!assertCanViewEmployee(req, res, emp)) return;
  const requests = db.prepare(`
    SELECT lr.*, lt.name AS leave_type, lt.color FROM leave_requests lr
    JOIN leave_types lt ON lt.id = lr.leave_type_id WHERE lr.employee_id = ? ORDER BY lr.created_at DESC
  `).all(emp.id);
  return ok(res, requests);
});

router.get('/:id/payslips', (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  if (!canViewSalary(req.user, emp.id)) return fail(res, 'Access denied', 403);
  const rows = db.prepare(`
    SELECT p.*, r.month_label FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id
    WHERE p.employee_id = ? ORDER BY p.month_key DESC
  `).all(emp.id);
  return ok(res, rows);
});

router.get('/:id/audit', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const emp = resolveEmployee(db, req.params.id);
  if (!emp) return fail(res, 'Employee not found', 404);
  const rows = db.prepare(`SELECT * FROM audit_logs WHERE entity_type = 'employee' AND entity_id = ? ORDER BY id DESC LIMIT 50`).all(String(emp.id));
  return ok(res, rows);
});

module.exports = router;
