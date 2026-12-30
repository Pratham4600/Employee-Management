const express = require('express');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');

const router = express.Router();
router.use(authenticate);

// ATTENDANCE
router.get('/attendance', (req, res) => {
  const db = getDb();
  const { employee_id, month, scope = 'self', page = 1, limit = 60 } = req.query;
  const targetEmp = employee_id ? Number(employee_id) : req.user.employee_id;
  const monthFilter = month || new Date().toISOString().slice(0, 7);

  if (scope === 'company' && ['super_admin', 'hr'].includes(req.user.role_name)) {
    const today = req.query.date || new Date().toISOString().slice(0, 10);
    const rows = db.prepare(`
      SELECT a.*, e.emp_code, e.display_name, d.name AS department_name
      FROM attendance_records a
      JOIN employees e ON e.id = a.employee_id
      LEFT JOIN departments d ON d.id = e.department_id
      WHERE a.att_date = ?
      ORDER BY e.emp_code ASC
    `).all(today);
    return ok(res, rows);
  }

  if (scope === 'team' && ['super_admin', 'hr', 'manager'].includes(req.user.role_name)) {
    const rows = db.prepare(`
      SELECT a.*, e.emp_code, e.display_name, e.avatar_color
      FROM attendance_records a
      JOIN employees e ON e.id = a.employee_id
      WHERE (e.reporting_manager_id = ? OR e.id = ?) AND a.att_date LIKE ?
      ORDER BY a.att_date DESC, e.emp_code ASC
    `).all(req.user.employee_id, req.user.employee_id, `${monthFilter}%`);
    return ok(res, rows);
  }

  const rows = db.prepare(`
    SELECT * FROM attendance_records
    WHERE employee_id = ? AND att_date LIKE ?
    ORDER BY att_date DESC
    LIMIT ? OFFSET ?
  `).all(targetEmp, `${monthFilter}%`, Number(limit), (Number(page) - 1) * Number(limit));

  const summary = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_days,
      SUM(CASE WHEN status = 'WFH' THEN 1 ELSE 0 END) AS wfh_days,
      SUM(CASE WHEN status = 'Leave' THEN 1 ELSE 0 END) AS leave_days,
      SUM(CASE WHEN status = 'Half-Day' THEN 1 ELSE 0 END) AS half_days,
      SUM(is_late) AS late_marks,
      ROUND(COALESCE(SUM(work_hours), 0), 1) AS total_hours,
      ROUND(COALESCE(SUM(overtime_hours), 0), 1) AS overtime_hours
    FROM attendance_records WHERE employee_id = ? AND att_date LIKE ?
  `).get(targetEmp, `${monthFilter}%`);

  return ok(res, { records: rows, summary, month: monthFilter });
});

router.post('/attendance/check-in', (req, res) => {
  const db = getDb();
  const empId = req.user.employee_id;
  if (!empId) return fail(res, 'No employee linked to user', 400);
  const today = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toTimeString().slice(0, 5);
  const mode = req.body?.work_mode === 'WFH' ? 'WFH' : 'Present';
  const isLate = nowTime > '09:45' ? 1 : 0;

  const existing = db.prepare('SELECT id FROM attendance_records WHERE employee_id = ? AND att_date = ?').get(empId, today);
  if (existing) {
    db.prepare('UPDATE attendance_records SET check_in = COALESCE(check_in, ?), status = ?, is_late = ? WHERE id = ?').run(nowTime, mode, isLate, existing.id);
  } else {
    db.prepare('INSERT INTO attendance_records (employee_id, att_date, check_in, status, is_late) VALUES (?, ?, ?, ?, ?)').run(empId, today, nowTime, mode, isLate);
  }
  return ok(res, { date: today, check_in: nowTime, status: mode }, 'Checked in successfully');
});

router.post('/attendance/check-out', (req, res) => {
  const db = getDb();
  const empId = req.user.employee_id;
  const today = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toTimeString().slice(0, 5);
  const rec = db.prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND att_date = ?').get(empId, today);
  if (!rec || !rec.check_in) return fail(res, 'Please check in first', 400);

  const [inH, inM] = rec.check_in.split(':').map(Number);
  const [outH, outM] = nowTime.split(':').map(Number);
  const workHours = Math.max(0, Number((((outH * 60 + outM) - (inH * 60 + inM)) / 60).toFixed(2)));
  const ot = Math.max(0, Number((workHours - 9).toFixed(2)));
  db.prepare('UPDATE attendance_records SET check_out = ?, work_hours = ?, overtime_hours = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(nowTime, workHours, ot, rec.id);
  return ok(res, { date: today, check_out: nowTime, work_hours: workHours }, 'Checked out successfully');
});

router.post('/attendance/override', requireRole('super_admin', 'hr'), (req, res) => {
  const { employee_id, att_date, check_in, check_out, status = 'Present', notes = 'Admin override' } = req.body || {};
  if (!employee_id || !att_date) return fail(res, 'employee_id and att_date required', 400);
  const db = getDb();
  db.prepare(`
    INSERT INTO attendance_records (employee_id, att_date, check_in, check_out, work_hours, status, notes)
    VALUES (?, ?, ?, ?, 9.0, ?, ?)
    ON CONFLICT(employee_id, att_date) DO UPDATE SET check_in=excluded.check_in, check_out=excluded.check_out, status=excluded.status, notes=excluded.notes
  `).run(Number(employee_id), att_date, check_in || '09:30', check_out || '18:30', status, notes);
  return ok(res, null, 'Attendance updated');
});

router.get('/attendance/regularisations', (req, res) => {
  const db = getDb();
  const isAdmin = ['super_admin', 'hr', 'manager'].includes(req.user.role_name);
  const rows = isAdmin
    ? db.prepare('SELECT r.*, e.emp_code, e.display_name FROM regularisation_requests r JOIN employees e ON e.id = r.employee_id ORDER BY r.id DESC').all()
    : db.prepare('SELECT r.*, e.emp_code, e.display_name FROM regularisation_requests r JOIN employees e ON e.id = r.employee_id WHERE r.employee_id = ? ORDER BY r.id DESC').all(req.user.employee_id);
  return ok(res, rows);
});

router.post('/attendance/regularisations', (req, res) => {
  const { att_date, requested_in, requested_out, reason } = req.body || {};
  if (!att_date || !requested_in || !requested_out || !reason) return fail(res, 'All fields are required', 400);
  const db = getDb();
  const r = db.prepare('INSERT INTO regularisation_requests (employee_id, att_date, requested_in, requested_out, reason) VALUES (?, ?, ?, ?, ?)').run(
    req.user.employee_id, att_date, requested_in, requested_out, reason
  );
  return ok(res, { id: r.lastInsertRowid }, 'Regularisation request submitted', 201);
});

router.patch('/attendance/regularisations/:id', requireRole('super_admin', 'hr', 'manager'), (req, res) => {
  const { status = 'Approved', comment = '' } = req.body || {};
  const db = getDb();
  const reg = db.prepare('SELECT * FROM regularisation_requests WHERE id = ?').get(Number(req.params.id));
  if (!reg) return fail(res, 'Request not found', 404);
  db.transaction(() => {
    db.prepare('UPDATE regularisation_requests SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, comment = ? WHERE id = ?').run(
      status, req.user.employee_id || 1, comment, reg.id
    );
    if (status === 'Approved') {
      db.prepare(`
        INSERT INTO attendance_records (employee_id, att_date, check_in, check_out, work_hours, status, notes)
        VALUES (?, ?, ?, ?, 9.0, 'Present', 'Regularised')
        ON CONFLICT(employee_id, att_date) DO UPDATE SET check_in=excluded.check_in, check_out=excluded.check_out, status='Present'
      `).run(reg.employee_id, reg.att_date, reg.requested_in, reg.requested_out);
    }
  })();
  return ok(res, null, `Regularisation ${status}`);
});

router.get('/holidays', (req, res) => {
  const db = getDb();
  return ok(res, db.prepare('SELECT * FROM holidays ORDER BY holiday_date ASC').all());
});

router.post('/holidays', requireRole('super_admin', 'hr'), (req, res) => {
  const { holiday_date, name, holiday_type = 'Public' } = req.body || {};
  if (!holiday_date || !name) return fail(res, 'holiday_date and name required', 400);
  const db = getDb();
  db.prepare('INSERT INTO holidays (holiday_date, name, holiday_type) VALUES (?, ?, ?)').run(holiday_date, name, holiday_type);
  return ok(res, null, 'Holiday added', 201);
});

// LEAVES
router.get('/leave-types', (req, res) => {
  const db = getDb();
  return ok(res, db.prepare('SELECT * FROM leave_types ORDER BY id ASC').all());
});

router.get('/leaves', (req, res) => {
  const db = getDb();
  const { status, scope = 'auto' } = req.query;
  const role = req.user.role_name;
  const empId = req.user.employee_id;

  const balances = empId
    ? db.prepare(`
        SELECT lb.*, lt.name AS leave_type, lt.code, lt.color, lt.is_paid
        FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
        WHERE lb.employee_id = ? AND lb.year = ?
      `).all(empId, new Date().getFullYear())
    : [];

  let where = [];
  let params = [];
  if (scope === 'mine' || role === 'employee') {
    where.push('lr.employee_id = ?');
    params.push(empId);
  } else if (role === 'manager' && scope !== 'all') {
    where.push('(e.reporting_manager_id = ? OR lr.employee_id = ?)');
    params.push(empId, empId);
  }
  if (status) {
    where.push('lr.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const requests = db.prepare(`
    SELECT lr.*, e.emp_code, e.display_name, e.avatar_color, e.department_id,
           d.name AS department_name, lt.name AS leave_type, lt.code AS leave_code, lt.color,
           ap.display_name AS approver_name
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    JOIN leave_types lt ON lt.id = lr.leave_type_id
    LEFT JOIN employees ap ON ap.id = lr.approver_id
    ${whereSql}
    ORDER BY CASE WHEN lr.status = 'Pending' THEN 0 ELSE 1 END, lr.from_date DESC
    LIMIT 150
  `).all(...params);

  const calendar = db.prepare(`
    SELECT lr.id, lr.from_date, lr.to_date, lr.days, e.display_name, e.emp_code, lt.name AS leave_type, lt.color
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    JOIN leave_types lt ON lt.id = lr.leave_type_id
    WHERE lr.status = 'Approved' AND lr.to_date >= date('now', '-15 days')
    ORDER BY lr.from_date ASC
  `).all();

  return ok(res, { balances, requests, calendar });
});

router.post('/leaves', (req, res) => {
  const db = getDb();
  const empId = req.user.employee_id;
  if (!empId) return fail(res, 'Employee profile required to apply leave', 400);

  const { leave_type_id, from_date, to_date, is_half_day = false, half_day_session = null, reason } = req.body || {};
  if (!leave_type_id || !from_date || !to_date || !reason) {
    return fail(res, 'leave_type_id, from_date, to_date, and reason are required', 400);
  }
  if (new Date(to_date) < new Date(from_date)) {
    return fail(res, 'To date cannot be earlier than From date', 400);
  }

  // Check overlap with approved/pending leaves
  const overlap = db.prepare(`
    SELECT id FROM leave_requests
    WHERE employee_id = ? AND status IN ('Approved', 'Pending')
      AND NOT (to_date < ? OR from_date > ?)
  `).get(empId, from_date, to_date);
  if (overlap) {
    return fail(res, 'Leave dates overlap with an existing pending or approved leave request', 409);
  }

  const diffDays = is_half_day ? 0.5 : Math.round((new Date(to_date) - new Date(from_date)) / 86400000) + 1;
  const lt = db.prepare('SELECT * FROM leave_types WHERE id = ?').get(Number(leave_type_id));
  if (!lt) return fail(res, 'Invalid leave type', 400);

  const yr = new Date(from_date).getFullYear();
  let bal = db.prepare('SELECT * FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?').get(empId, lt.id, yr);
  if (!bal && lt.is_paid) {
    db.prepare('INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending, balance) VALUES (?, ?, ?, ?, 0, 0, ?)').run(empId, lt.id, yr, lt.annual_quota, lt.annual_quota);
    bal = db.prepare('SELECT * FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?').get(empId, lt.id, yr);
  }
  if (lt.is_paid && bal && bal.balance < diffDays) {
    return fail(res, `Insufficient ${lt.name} balance (available: ${bal.balance} days, requested: ${diffDays} days)`, 400);
  }

  const emp = db.prepare('SELECT reporting_manager_id FROM employees WHERE id = ?').get(empId);
  const reqId = db.transaction(() => {
    const r = db.prepare(`
      INSERT INTO leave_requests (employee_id, leave_type_id, from_date, to_date, days, is_half_day, half_day_session, reason, status, approver_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
    `).run(empId, lt.id, from_date, to_date, diffDays, is_half_day ? 1 : 0, half_day_session, reason, emp?.reporting_manager_id || 4);
    if (bal) {
      db.prepare('UPDATE leave_balances SET pending = pending + ?, balance = balance - ? WHERE id = ?').run(diffDays, diffDays, bal.id);
    }
    return r.lastInsertRowid;
  })();

  logAudit({ user: req.user, action: 'APPLY_LEAVE', entityType: 'leave_request', entityId: reqId, newValues: { from_date, to_date, days: diffDays }, ip: req.ip });
  return ok(res, { id: reqId }, 'Leave request submitted', 201);
});

router.patch('/leaves/:id/approve', requireRole('super_admin', 'hr', 'manager'), (req, res) => {
  const db = getDb();
  const lr = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(Number(req.params.id));
  if (!lr) return fail(res, 'Leave request not found', 404);
  if (lr.status !== 'Pending') return fail(res, 'Only pending leave requests can be approved', 400);

  const comment = req.body?.comment || 'Approved';
  db.transaction(() => {
    db.prepare("UPDATE leave_requests SET status = 'Approved', approver_id = ?, approver_comment = ?, actioned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
      req.user.employee_id || 4, comment, lr.id
    );
    const yr = new Date(lr.from_date).getFullYear();
    db.prepare('UPDATE leave_balances SET pending = MAX(0, pending - ?), used = used + ? WHERE employee_id = ? AND leave_type_id = ? AND year = ?').run(
      lr.days, lr.days, lr.employee_id, lr.leave_type_id, yr
    );
  })();
  logAudit({ user: req.user, action: 'APPROVE_LEAVE', entityType: 'leave_request', entityId: lr.id, ip: req.ip });
  return ok(res, null, 'Leave request approved');
});

router.patch('/leaves/:id/reject', requireRole('super_admin', 'hr', 'manager'), (req, res) => {
  const db = getDb();
  const lr = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(Number(req.params.id));
  if (!lr) return fail(res, 'Leave request not found', 404);
  if (lr.status !== 'Pending') return fail(res, 'Only pending leave requests can be rejected', 400);

  const comment = req.body?.comment || 'Rejected by manager/HR';
  db.transaction(() => {
    db.prepare("UPDATE leave_requests SET status = 'Rejected', approver_id = ?, approver_comment = ?, actioned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
      req.user.employee_id || 4, comment, lr.id
    );
    const yr = new Date(lr.from_date).getFullYear();
    db.prepare('UPDATE leave_balances SET pending = MAX(0, pending - ?), balance = balance + ? WHERE employee_id = ? AND leave_type_id = ? AND year = ?').run(
      lr.days, lr.days, lr.employee_id, lr.leave_type_id, yr
    );
  })();
  logAudit({ user: req.user, action: 'REJECT_LEAVE', entityType: 'leave_request', entityId: lr.id, ip: req.ip });
  return ok(res, null, 'Leave request rejected');
});

module.exports = router;
