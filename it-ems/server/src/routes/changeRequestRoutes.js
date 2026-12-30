const express = require('express');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');

const router = express.Router();
router.use(authenticate);

function applySalaryRevision(db, empId, { annual_ctc_inr, reason = 'Salary Revision', effective_date }, actorEmpId) {
  const cur = db.prepare('SELECT * FROM salary_structures WHERE employee_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1').get(empId);
  const oldCtc = cur ? cur.annual_ctc_paise : 0;
  const newCtc = Math.round(Number(annual_ctc_inr) * 100);
  const eff = effective_date || new Date().toISOString().slice(0, 10);
  const hikePct = oldCtc ? Number((((newCtc - oldCtc) / oldCtc) * 100).toFixed(1)) : 0;

  db.prepare('UPDATE salary_structures SET is_current = 0 WHERE employee_id = ?').run(empId);
  const monthlyGross = Math.round((newCtc * 0.90) / 12);
  const basic = Math.round(monthlyGross * 0.45);
  const hra = Math.round(basic * 0.40);
  const special = monthlyGross - basic - hra;
  const pf = Math.min(Math.round(basic * 0.12), 180000);
  const pt = 20000;
  const net = monthlyGross - pf - pt;
  const r = db.prepare('INSERT INTO salary_structures (employee_id, effective_from, annual_ctc_paise, monthly_gross_paise, monthly_net_paise, is_current) VALUES (?, ?, ?, ?, ?, 1)').run(empId, eff, newCtc, monthlyGross, net);
  const insC = db.prepare('INSERT INTO salary_components (structure_id, name, component_type, monthly_amount_paise, annual_amount_paise) VALUES (?, ?, ?, ?, ?)');
  insC.run(r.lastInsertRowid, 'Basic Salary', 'Earning', basic, basic * 12);
  insC.run(r.lastInsertRowid, 'House Rent Allowance (HRA)', 'Earning', hra, hra * 12);
  insC.run(r.lastInsertRowid, 'Special Allowance', 'Earning', special, special * 12);
  insC.run(r.lastInsertRowid, 'Provident Fund (Employee)', 'Deduction', pf, pf * 12);
  insC.run(r.lastInsertRowid, 'Professional Tax (PT)', 'Deduction', pt, pt * 12);
  db.prepare('INSERT INTO salary_revisions (employee_id, effective_date, old_ctc_paise, new_ctc_paise, hike_pct, reason, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    empId, eff, oldCtc, newCtc, hikePct, reason, actorEmpId || 1
  );
}

router.get('/change-requests/pending-for-me', (req, res) => {
  const db = getDb();
  const role = req.user.role_name;
  const empId = req.user.employee_id || -1;

  const rows = db.prepare(`
    SELECT cr.*, e.emp_code, e.display_name AS target_name, d.name AS target_department, g.title AS target_designation
    FROM employee_change_requests cr
    JOIN employees e ON e.id = cr.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    WHERE cr.status = 'Pending'
      AND (
        (cr.request_type IN ('UPDATE', 'SALARY_UPDATE') AND cr.employee_id = ?)
        OR
        (cr.request_type = 'DELETE' AND cr.approver_role = ?)
      )
    ORDER BY cr.id ASC
  `).all(empId, role);

  return ok(res, rows.map((r) => ({ ...r, changes: JSON.parse(r.changes_json || '{}') })));
});

router.get('/change-requests', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT cr.*, e.emp_code, e.display_name AS target_name
    FROM employee_change_requests cr
    JOIN employees e ON e.id = cr.employee_id
    ORDER BY cr.id DESC LIMIT 60
  `).all();
  return ok(res, rows.map((r) => ({ ...r, changes: JSON.parse(r.changes_json || '{}') })));
});

router.post('/change-requests/:id/respond', (req, res) => {
  const { decision, comment = '' } = req.body || {};
  if (!['Approved', 'Rejected'].includes(decision)) {
    return fail(res, "decision must be 'Approved' or 'Rejected'", 400);
  }

  const db = getDb();
  const cr = db.prepare('SELECT * FROM employee_change_requests WHERE id = ?').get(Number(req.params.id));
  if (!cr) return fail(res, 'Change request not found', 404);
  if (cr.status !== 'Pending') return fail(res, `Request is already ${cr.status}`, 400);

  // Strict authorization check
  if (cr.request_type === 'DELETE') {
    if (req.user.role_name !== cr.approver_role) {
      return fail(res, `Only ${cr.approver_role.toUpperCase()} can confirm this employee deletion`, 403);
    }
  } else {
    if (Number(req.user.employee_id) !== Number(cr.employee_id)) {
      return fail(res, 'Only the affected employee can confirm or decline changes to their details', 403);
    }
  }

  const changes = JSON.parse(cr.changes_json || '{}');
  const targetEmp = db.prepare('SELECT * FROM employees WHERE id = ?').get(cr.employee_id);

  db.transaction(() => {
    db.prepare(`
      UPDATE employee_change_requests
      SET status = ?, responded_by_user_id = ?, response_comment = ?, responded_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(decision, req.user.id, comment, cr.id);

    if (decision === 'Approved') {
      if (cr.request_type === 'UPDATE') {
        const updates = [];
        const params = [];
        for (const [col, diff] of Object.entries(changes)) {
          updates.push(`${col} = ?`);
          params.push(diff.new_value);
        }
        if (updates.length) {
          updates.push('updated_at = CURRENT_TIMESTAMP');
          params.push(cr.employee_id);
          db.prepare(`UPDATE employees SET ${updates.join(', ')} WHERE id = ?`).run(...params);
        }
      } else if (cr.request_type === 'SALARY_UPDATE') {
        applySalaryRevision(db, cr.employee_id, changes.payload || {}, cr.requested_by_user_id);
      } else if (cr.request_type === 'DELETE') {
        db.prepare('UPDATE employees SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cr.employee_id);
        db.prepare('UPDATE users SET is_active = 0 WHERE employee_id = ?').run(cr.employee_id);
      }
    }

    // Notify requester of outcome
    db.prepare(`
      INSERT INTO notifications (user_id, title, message, notif_type, link)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      cr.requested_by_user_id,
      `Change Request ${decision}: ${targetEmp?.emp_code || ''}`,
      `${req.user.display_name || req.user.email} ${decision.toLowerCase()} the ${cr.request_type} request for ${targetEmp?.display_name || 'employee'}.`,
      decision === 'Approved' ? 'success' : 'warning',
      cr.request_type === 'DELETE' && decision === 'Approved' ? '#/employees' : `#/employees/${targetEmp?.emp_code || cr.employee_id}`
    );
  })();

  logAudit({
    user: req.user,
    action: `${decision === 'Approved' ? 'APPROVE' : 'REJECT'}_EMPLOYEE_${cr.request_type}`,
    entityType: 'employee',
    entityId: cr.employee_id,
    newValues: { changeRequestId: cr.id, decision, comment },
    ip: req.ip,
  });

  return ok(res, { id: cr.id, status: decision }, decision === 'Approved'
    ? 'Confirmation recorded and changes have been applied.'
    : 'Change request was declined; no changes were made.');
});

module.exports = router;
