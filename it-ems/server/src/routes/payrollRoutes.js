const express = require('express');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole, canViewSalary } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');
const { callPyBinary } = require('../utils/pyClient');

const router = express.Router();
router.use(authenticate);

router.get('/payroll', (req, res) => {
  const db = getDb();
  const role = req.user.role_name;
  if (!['super_admin', 'hr'].includes(role)) {
    // Employee / Manager / IT Admin sees only own payslips
    const mySlips = db.prepare(`
      SELECT p.*, r.month_label, r.status AS run_status
      FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id
      WHERE p.employee_id = ? ORDER BY p.month_key DESC
    `).all(req.user.employee_id || -1);
    return ok(res, { runs: [], myPayslips: mySlips });
  }
  const runs = db.prepare('SELECT * FROM payroll_runs ORDER BY month_key DESC').all();
  return ok(res, { runs });
});

router.get('/payroll/:month', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const run = db.prepare('SELECT * FROM payroll_runs WHERE month_key = ?').get(req.params.month);
  if (!run) return fail(res, 'Payroll run not found for month', 404);
  const slips = db.prepare(`
    SELECT p.*, e.emp_code, e.display_name, d.name AS department_name, g.title AS designation_title
    FROM payslips p
    JOIN employees e ON e.id = p.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    WHERE p.payroll_run_id = ?
    ORDER BY e.emp_code ASC
  `).all(run.id);
  return ok(res, { run, payslips: slips });
});

router.post('/payroll/run', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const monthKey = req.body?.month_key || new Date().toISOString().slice(0, 7);
  const run = db.prepare('SELECT * FROM payroll_runs WHERE month_key = ?').get(monthKey);
  if (run && run.status === 'Paid') return fail(res, 'Payroll for this month is already locked and Paid', 400);

  const activeEmps = db.prepare("SELECT id FROM employees WHERE deleted_at IS NULL AND status IN ('Active','On Notice','On Leave')").all();
  let totalGross = 0;
  let totalDed = 0;
  let totalNet = 0;
  let empCount = 0;

  db.transaction(() => {
    let runId = run?.id;
    if (!runId) {
      const label = new Date(`${monthKey}-01`).toLocaleString('en-US', { month: 'long', year: 'numeric' });
      const r = db.prepare("INSERT INTO payroll_runs (month_key, month_label, status) VALUES (?, ?, 'Processed')").run(monthKey, label);
      runId = r.lastInsertRowid;
    } else {
      db.prepare('DELETE FROM payslips WHERE payroll_run_id = ?').run(runId);
    }

    const insPS = db.prepare(`
      INSERT INTO payslips (payroll_run_id, employee_id, month_key, working_days, paid_days, lop_days, gross_paise, total_deductions_paise, bonus_paise, reimbursement_paise, loan_emi_paise, net_paise, ytd_gross_paise, ytd_tax_paise, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Processed')
    `);
    const insPSI = db.prepare('INSERT INTO payslip_items (payslip_id, name, item_type, amount_paise) VALUES (?, ?, ?, ?)');

    for (const { id: eid } of activeEmps) {
      const struct = db.prepare('SELECT * FROM salary_structures WHERE employee_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1').get(eid);
      if (!struct) continue;
      const comps = db.prepare('SELECT * FROM salary_components WHERE structure_id = ?').all(struct.id);
      const earnings = comps.filter((c) => c.component_type === 'Earning');
      const deds = comps.filter((c) => c.component_type === 'Deduction');

      const lopRow = db.prepare(`
        SELECT COALESCE(SUM(lr.days), 0) AS lop FROM leave_requests lr
        JOIN leave_types lt ON lt.id = lr.leave_type_id
        WHERE lr.employee_id = ? AND lt.is_paid = 0 AND lr.status = 'Approved' AND lr.from_date LIKE ?
      `).get(eid, `${monthKey}%`);
      const lopDays = Number(lopRow?.lop || 0);
      const workingDays = 22;
      const paidDays = Math.max(0, workingDays - lopDays);
      const ratio = paidDays / workingDays;

      const gross = Math.round(struct.monthly_gross_paise * ratio);
      const reimbRow = db.prepare("SELECT COALESCE(SUM(amount_paise), 0) AS amt FROM reimbursements WHERE employee_id = ? AND status = 'Approved'").get(eid);
      const reimb = Number(reimbRow?.amt || 0);
      const loanRow = db.prepare("SELECT COALESCE(SUM(emi_paise), 0) AS emi FROM loans_advances WHERE employee_id = ? AND status = 'Active'").get(eid);
      const emi = Number(loanRow?.emi || 0);

      const baseDed = deds.reduce((s, d) => s + d.monthly_amount_paise, 0);
      const ded = baseDed + emi;
      const net = gross + reimb - ded;

      const psRes = insPS.run(runId, eid, monthKey, workingDays, paidDays, lopDays, gross, ded, 0, reimb, emi, net, gross * 7, Math.round(baseDed * 3));
      const pid = psRes.lastInsertRowid;
      for (const e of earnings) insPSI.run(pid, e.name, 'Earning', Math.round(e.monthly_amount_paise * ratio));
      if (reimb) insPSI.run(pid, 'Approved Reimbursements', 'Earning', reimb);
      for (const d of deds) insPSI.run(pid, d.name, 'Deduction', d.monthly_amount_paise);
      if (emi) insPSI.run(pid, 'Loan / Advance EMI', 'Deduction', emi);

      totalGross += gross + reimb;
      totalDed += ded;
      totalNet += net;
      empCount += 1;
    }

    db.prepare(`
      UPDATE payroll_runs SET status = 'Processed', total_employees = ?, total_gross_paise = ?, total_deductions_paise = ?, total_net_paise = ?, processed_by = ?, processed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(empCount, totalGross, totalDed, totalNet, req.user.id, runId);
  })();

  logAudit({ user: req.user, action: 'RUN_PAYROLL', entityType: 'payroll_run', entityId: monthKey, newValues: { empCount, totalNet }, ip: req.ip });
  return ok(res, { month_key: monthKey, status: 'Processed', total_employees: empCount, total_net_paise: totalNet }, `Payroll calculated & processed for ${monthKey}`);
});

router.post('/payroll/:month/approve', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const run = db.prepare('SELECT * FROM payroll_runs WHERE month_key = ?').get(req.params.month);
  if (!run) return fail(res, 'Payroll run not found', 404);
  db.transaction(() => {
    db.prepare("UPDATE payroll_runs SET status = 'Paid', paid_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(run.id);
    db.prepare("UPDATE payslips SET status = 'Paid' WHERE payroll_run_id = ?").run(run.id);
    db.prepare("UPDATE reimbursements SET status = 'Paid' WHERE status = 'Approved'").run();
  })();
  logAudit({ user: req.user, action: 'APPROVE_PAYROLL', entityType: 'payroll_run', entityId: run.month_key, ip: req.ip });
  return ok(res, null, `Payroll ${run.month_key} locked & marked as Paid`);
});

router.get('/payroll/:month/bank-csv', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT e.emp_code, e.display_name, b.bank_name, b.account_masked, b.ifsc_code, ROUND(p.net_paise / 100.0, 2) AS net_inr
    FROM payslips p
    JOIN employees e ON e.id = p.employee_id
    LEFT JOIN bank_accounts b ON b.employee_id = e.id
    WHERE p.month_key = ?
  `).all(req.params.month);
  const header = 'emp_code,display_name,bank_name,account_masked,ifsc_code,net_inr\n';
  const body = rows.map((r) => `${r.emp_code},"${r.display_name}","${r.bank_name || ''}","${r.account_masked || ''}","${r.ifsc_code || ''}",${r.net_inr}`).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="bank_transfer_${req.params.month}.csv"`);
  return res.send(header + body);
});

router.get('/payslips/:id/pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const slip = db.prepare(`
      SELECT p.*, r.month_label FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE p.id = ?
    `).get(Number(req.params.id));
    if (!slip) return fail(res, 'Payslip not found', 404);
    if (!canViewSalary(req.user, slip.employee_id)) return fail(res, 'Access denied to this payslip', 403);

    const emp = db.prepare(`
      SELECT e.*, d.name AS department_name, g.title AS designation_title, l.name AS location_name,
             b.account_masked AS bank_masked, st.pan_masked, st.uan
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN designations g ON g.id = e.designation_id
      LEFT JOIN locations l ON l.id = e.location_id
      LEFT JOIN bank_accounts b ON b.employee_id = e.id
      LEFT JOIN employee_statutory_ids st ON st.employee_id = e.id
      WHERE e.id = ?
    `).get(slip.employee_id);
    const items = db.prepare('SELECT * FROM payslip_items WHERE payslip_id = ?').all(slip.id);

    const { buffer, contentType, disposition } = await callPyBinary('/py/payslip-pdf', {
      month_key: slip.month_key,
      month_label: slip.month_label,
      employee: emp,
      payslip: slip,
      items,
    });
    res.setHeader('Content-Type', contentType);
    if (disposition) res.setHeader('Content-Disposition', disposition);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// Reimbursements & Loans & F&F
router.get('/reimbursements', (req, res) => {
  const db = getDb();
  const isAdmin = ['super_admin', 'hr'].includes(req.user.role_name);
  const rows = isAdmin
    ? db.prepare('SELECT r.*, e.emp_code, e.display_name FROM reimbursements r JOIN employees e ON e.id = r.employee_id ORDER BY r.id DESC').all()
    : db.prepare('SELECT r.*, e.emp_code, e.display_name FROM reimbursements r JOIN employees e ON e.id = r.employee_id WHERE r.employee_id = ? ORDER BY r.id DESC').all(req.user.employee_id || -1);
  return ok(res, rows);
});

router.post('/reimbursements', (req, res) => {
  const { category, amount_inr, claim_date, description } = req.body || {};
  if (!category || !amount_inr || !description) return fail(res, 'category, amount_inr, description required', 400);
  const db = getDb();
  const r = db.prepare('INSERT INTO reimbursements (employee_id, category, amount_paise, claim_date, description) VALUES (?, ?, ?, ?, ?)').run(
    req.user.employee_id, category, Math.round(Number(amount_inr) * 100), claim_date || new Date().toISOString().slice(0, 10), description
  );
  return ok(res, { id: r.lastInsertRowid }, 'Reimbursement claim submitted', 201);
});

router.patch('/reimbursements/:id', requireRole('super_admin', 'hr'), (req, res) => {
  const { status = 'Approved', comment = '' } = req.body || {};
  const db = getDb();
  db.prepare('UPDATE reimbursements SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, comment = ? WHERE id = ?').run(
    status, req.user.employee_id || 4, comment, Number(req.params.id)
  );
  return ok(res, null, `Reimbursement ${status}`);
});

router.get('/loans', requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT l.*, e.emp_code, e.display_name FROM loans_advances l JOIN employees e ON e.id = l.employee_id ORDER BY l.id DESC').all();
  return ok(res, rows);
});

router.post('/payroll/fnf-calculate', requireRole('super_admin', 'hr'), (req, res) => {
  const { employee_id, payable_days = 15, leave_encash_days = 5, bonus_inr = 0, recovery_inr = 0 } = req.body || {};
  const db = getDb();
  const struct = db.prepare('SELECT * FROM salary_structures WHERE employee_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1').get(Number(employee_id));
  if (!struct) return fail(res, 'Salary structure not found', 404);
  const perDay = struct.monthly_gross_paise / 30;
  const salaryPay = Math.round(perDay * Number(payable_days));
  const encashPay = Math.round(perDay * Number(leave_encash_days));
  const loanRem = db.prepare("SELECT COALESCE(SUM(remaining_paise), 0) AS rem FROM loans_advances WHERE employee_id = ? AND status = 'Active'").get(Number(employee_id)).rem;
  const netFnf = salaryPay + encashPay + Math.round(Number(bonus_inr) * 100) - loanRem - Math.round(Number(recovery_inr) * 100);
  return ok(res, {
    salary_payable_inr: Math.round(salaryPay / 100),
    leave_encashment_inr: Math.round(encashPay / 100),
    loan_recovery_inr: Math.round(loanRem / 100),
    other_recovery_inr: Number(recovery_inr),
    net_fnf_inr: Math.round(netFnf / 100),
  });
});

module.exports = router;
