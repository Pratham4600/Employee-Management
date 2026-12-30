const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const bcrypt = require('bcryptjs');
const { getDb, initSchema } = require('../db/database');
const { encryptField } = require('../src/utils/crypto');
const logger = require('../src/utils/logger');

function getSeedPayloadFromPython() {
  const scriptPath = path.resolve(__dirname, '..', '..', 'pyservice', 'seed_data.py');
  const pythonCmd = process.env.PYTHON_BIN || 'python';
  const stdout = execFileSync(pythonCmd, [scriptPath, '--json'], {
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
  });
  return JSON.parse(stdout);
}

function wipeAllTables(db) {
  db.exec('PRAGMA foreign_keys = OFF;');
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => r.name);
  for (const tbl of tables) {
    db.exec(`DROP TABLE IF EXISTS "${tbl}";`);
  }
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
}

function seedDatabase({ force = false, payloadOverride = null } = {}) {
  const db = getDb();
  const existingCount = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get()?.cnt || 0;
  if (existingCount > 0 && !force) {
    return { seeded: false, employees: existingCount };
  }

  if (force) {
    logger.info('Resetting database schema for fresh demo seed...');
    wipeAllTables(db);
  }

  const payload = payloadOverride || getSeedPayloadFromPython();

  // Pre-hash the 6 unique passwords once for speed & determinism
  const passwordHashes = {};
  for (const u of payload.users) {
    if (!passwordHashes[u.plain_password]) {
      passwordHashes[u.plain_password] = bcrypt.hashSync(u.plain_password, 8);
    }
  }

  const insertAll = db.transaction(() => {
    const insRole = db.prepare('INSERT INTO roles (id, name, display_name, description) VALUES (?, ?, ?, ?)');
    for (const r of payload.roles) insRole.run(r.id, r.name, r.display_name, r.description);

    const insPerm = db.prepare('INSERT INTO permissions (code, module, description) VALUES (?, ?, ?)');
    const permIdMap = {};
    for (const [code, mod, desc] of payload.permissions) {
      const res = insPerm.run(code, mod, desc);
      permIdMap[code] = res.lastInsertRowid;
    }

    const roleByName = Object.fromEntries(payload.roles.map((r) => [r.name, r.id]));
    const insRP = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
    for (const [rName, codes] of Object.entries(payload.role_perm_map)) {
      for (const c of codes) {
        insRP.run(roleByName[rName], permIdMap[c]);
      }
    }

    const insLoc = db.prepare('INSERT INTO locations (id, name, city, state, country, address, is_hq) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const l of payload.locations) insLoc.run(l.id, l.name, l.city, l.state, l.country, l.address, l.is_hq);

    const insShift = db.prepare('INSERT INTO shifts (id, name, start_time, end_time, grace_minutes, working_hours, weekly_off) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const s of payload.shifts) insShift.run(s.id, s.name, s.start_time, s.end_time, s.grace_minutes, s.working_hours, s.weekly_off);

    const insDept = db.prepare('INSERT INTO departments (id, code, name, cost_center, description) VALUES (?, ?, ?, ?, ?)');
    for (const d of payload.departments) insDept.run(d.id, d.code, d.name, d.cost_center, d.description);

    const insDesig = db.prepare('INSERT INTO designations (id, title, level, department_id, min_ctc_paise, max_ctc_paise) VALUES (?, ?, ?, ?, ?, ?)');
    for (const d of payload.designations) insDesig.run(d.id, d.title, d.level, d.department_id, d.min_ctc_paise, d.max_ctc_paise);

    const insEmp = db.prepare(`
      INSERT INTO employees (
        id, emp_code, first_name, middle_name, last_name, display_name, dob, gender, marital_status,
        blood_group, nationality, personal_email, personal_phone, work_email, work_phone, avatar_url,
        avatar_color, doj, probation_end_date, confirmation_date, department_id, designation_id,
        job_level, employment_type, work_mode, location_id, desk_number, reporting_manager_id,
        hr_partner_id, status, shift_id, weekly_off, notice_date, last_working_day, bench_status, bio, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of payload.employees) {
      insEmp.run(
        e.id, e.emp_code, e.first_name, e.middle_name, e.last_name, e.display_name, e.dob, e.gender,
        e.marital_status, e.blood_group, e.nationality, e.personal_email, e.personal_phone, e.work_email,
        e.work_phone, e.avatar_url, e.avatar_color, e.doj, e.probation_end_date, e.confirmation_date,
        e.department_id, e.designation_id, e.job_level, e.employment_type, e.work_mode, e.location_id,
        e.desk_number, null, null, e.status, e.shift_id, e.weekly_off,
        e.notice_date, e.last_working_day, e.bench_status, e.bio, e.deleted_at
      );
    }
    const updEmpMgr = db.prepare('UPDATE employees SET reporting_manager_id = ?, hr_partner_id = ? WHERE id = ?');
    for (const e of payload.employees) {
      updEmpMgr.run(e.reporting_manager_id, e.hr_partner_id, e.id);
    }

    const insUser = db.prepare('INSERT INTO users (id, email, password_hash, role_id, employee_id, is_active, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const u of payload.users) {
      insUser.run(u.id, u.email, passwordHashes[u.plain_password], u.role_id, u.employee_id, u.is_active, u.deleted_at);
    }

    const insAddr = db.prepare('INSERT INTO employee_addresses (employee_id, address_type, line1, line2, city, state, country, pin_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const a of payload.addresses) insAddr.run(a.employee_id, a.address_type, a.line1, a.line2, a.city, a.state, a.country, a.pin_code);

    const insEC = db.prepare('INSERT INTO emergency_contacts (employee_id, name, relation, phone, is_primary) VALUES (?, ?, ?, ?, ?)');
    for (const ec of payload.emergency_contacts) insEC.run(ec.employee_id, ec.name, ec.relation, ec.phone, ec.is_primary);

    const insDep = db.prepare('INSERT INTO dependents (employee_id, name, relation, dob) VALUES (?, ?, ?, ?)');
    for (const dp of payload.dependents) insDep.run(dp.employee_id, dp.name, dp.relation, dp.dob);

    const insEdu = db.prepare('INSERT INTO employee_education (employee_id, degree, institute, passing_year, grade) VALUES (?, ?, ?, ?, ?)');
    for (const ed of payload.education_rows) insEdu.run(ed.employee_id, ed.degree, ed.institute, ed.passing_year, ed.grade);

    const insExp = db.prepare('INSERT INTO employee_experience (employee_id, company_name, role_title, from_date, to_date, reason_for_leaving) VALUES (?, ?, ?, ?, ?, ?)');
    for (const ex of payload.experience_rows) insExp.run(ex.employee_id, ex.company_name, ex.role_title, ex.from_date, ex.to_date, ex.reason_for_leaving);

    const insStat = db.prepare('INSERT INTO employee_statutory_ids (employee_id, pan_enc, pan_masked, aadhaar_enc, aadhaar_masked, uan, esi_number, passport_number_enc, passport_masked, passport_expiry) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const st of payload.statutory_rows) {
      insStat.run(
        st.employee_id,
        encryptField(st.pan_plain), st.pan_masked,
        encryptField(st.aadhaar_plain), st.aadhaar_masked,
        st.uan, st.esi_number,
        encryptField(st.passport_plain), st.passport_masked, st.passport_expiry
      );
    }

    const insBank = db.prepare('INSERT INTO bank_accounts (employee_id, account_holder, bank_name, account_number_enc, account_masked, ifsc_code, branch_name) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const b of payload.bank_rows) {
      insBank.run(b.employee_id, b.account_holder, b.bank_name, encryptField(b.account_plain), b.account_masked, b.ifsc_code, b.branch_name);
    }

    const insSalS = db.prepare('INSERT INTO salary_structures (id, employee_id, effective_from, annual_ctc_paise, monthly_gross_paise, monthly_net_paise, employer_pf_paise, gratuity_paise, insurance_paise, is_current) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const s of payload.salary_structures) insSalS.run(s.id, s.employee_id, s.effective_from, s.annual_ctc_paise, s.monthly_gross_paise, s.monthly_net_paise, s.employer_pf_paise, s.gratuity_paise, s.insurance_paise, s.is_current);

    const insSalC = db.prepare('INSERT INTO salary_components (structure_id, name, component_type, monthly_amount_paise, annual_amount_paise, is_taxable) VALUES (?, ?, ?, ?, ?, ?)');
    for (const c of payload.salary_components) insSalC.run(c.structure_id, c.name, c.component_type, c.monthly_amount_paise, c.annual_amount_paise, c.is_taxable);

    const insRev = db.prepare('INSERT INTO salary_revisions (employee_id, effective_date, old_ctc_paise, new_ctc_paise, hike_pct, reason, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of payload.salary_revisions) insRev.run(r.employee_id, r.effective_date, r.old_ctc_paise, r.new_ctc_paise, r.hike_pct, r.reason, r.approved_by);

    const insLoan = db.prepare('INSERT INTO loans_advances (employee_id, loan_type, principal_paise, emi_paise, remaining_paise, start_date, tenure_months, status, approved_by, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const l of payload.loans_advances) insLoan.run(l.employee_id, l.loan_type, l.principal_paise, l.emi_paise, l.remaining_paise, l.start_date, l.tenure_months, l.status, l.approved_by, l.reason);

    const insReimb = db.prepare('INSERT INTO reimbursements (employee_id, category, amount_paise, claim_date, description, status, reviewed_by) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const rb of payload.reimbursements) insReimb.run(rb.employee_id, rb.category, rb.amount_paise, rb.claim_date, rb.description, rb.status, rb.reviewed_by);

    const insPR = db.prepare('INSERT INTO payroll_runs (id, month_key, month_label, status, total_employees, total_gross_paise, total_deductions_paise, total_net_paise, processed_by, processed_at, paid_at, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const pr of payload.payroll_runs) insPR.run(pr.id, pr.month_key, pr.month_label, pr.status, pr.total_employees, pr.total_gross_paise, pr.total_deductions_paise, pr.total_net_paise, pr.processed_by, pr.processed_at, pr.paid_at, pr.notes);

    const insPS = db.prepare('INSERT INTO payslips (id, payroll_run_id, employee_id, month_key, working_days, paid_days, lop_days, gross_paise, total_deductions_paise, bonus_paise, reimbursement_paise, loan_emi_paise, net_paise, ytd_gross_paise, ytd_tax_paise, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const ps of payload.payslips) insPS.run(ps.id, ps.payroll_run_id, ps.employee_id, ps.month_key, ps.working_days, ps.paid_days, ps.lop_days, ps.gross_paise, ps.total_deductions_paise, ps.bonus_paise, ps.reimbursement_paise, ps.loan_emi_paise, ps.net_paise, ps.ytd_gross_paise, ps.ytd_tax_paise, ps.status);

    const insPSI = db.prepare('INSERT INTO payslip_items (payslip_id, name, item_type, amount_paise) VALUES (?, ?, ?, ?)');
    for (const psi of payload.payslip_items) insPSI.run(psi.payslip_id, psi.name, psi.item_type, psi.amount_paise);

    const insACat = db.prepare('INSERT INTO asset_categories (id, name, prefix, icon, description) VALUES (?, ?, ?, ?, ?)');
    for (const ac of payload.asset_categories) insACat.run(ac.id, ac.name, ac.prefix, ac.icon, ac.description);

    const insACF = db.prepare('INSERT INTO asset_category_fields (category_id, field_key, field_label, field_type, options, is_required) VALUES (?, ?, ?, ?, ?, ?)');
    for (const [cid, fk, fl, ft, opt, req] of payload.category_fields) insACF.run(cid, fk, fl, ft, opt, req);

    const insAsset = db.prepare(`
      INSERT INTO assets (
        id, asset_code, category_id, brand, model, serial_number, asset_tag, purchase_date,
        purchase_price_paise, vendor, invoice_number, warranty_start, warranty_end, amc_details,
        condition, status, location_id, current_employee_id, config, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of payload.assets) {
      insAsset.run(
        a.id, a.asset_code, a.category_id, a.brand, a.model, a.serial_number, a.asset_tag, a.purchase_date,
        a.purchase_price_paise, a.vendor || null, a.invoice_number || null, a.warranty_start || null,
        a.warranty_end || null, a.amc_details || null, a.condition, a.status, a.location_id,
        a.current_employee_id, a.config, a.notes || null
      );
    }

    const insAA = db.prepare(`
      INSERT INTO asset_assignments (
        asset_id, employee_id, issued_at, issued_by, issue_condition, accessories_issued,
        purpose, ack_at, returned_at, received_by, return_condition, data_wiped, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const aa of payload.asset_assignments) {
      insAA.run(
        aa.asset_id, aa.employee_id, aa.issued_at, aa.issued_by, aa.issue_condition || 'Good',
        aa.accessories_issued || '[]', aa.purpose || null, aa.ack_at || null, aa.returned_at || null,
        aa.received_by || null, aa.return_condition || null, aa.data_wiped || 0, aa.notes || null
      );
    }

    const insTkt = db.prepare('INSERT INTO asset_tickets (id, ticket_code, asset_id, reported_by, reported_at, issue_summary, description, priority, status, assigned_to, resolved_at, resolution_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const t of payload.asset_tickets) {
      insTkt.run(t.id, t.ticket_code, t.asset_id, t.reported_by, t.reported_at, t.issue_summary, t.description || null, t.priority, t.status, t.assigned_to, t.resolved_at || null, t.resolution_notes || null);
    }

    const insMaint = db.prepare('INSERT INTO asset_maintenance (asset_id, ticket_id, maintenance_type, vendor, sent_date, expected_return_date, actual_return_date, cost_paise, is_warranty_claim, upgrade_details, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const m of payload.asset_maintenance) {
      insMaint.run(m.asset_id, m.ticket_id || null, m.maintenance_type, m.vendor, m.sent_date, m.expected_return_date || null, m.actual_return_date || null, m.cost_paise || 0, m.is_warranty_claim || 0, m.upgrade_details || null, m.status, m.notes || null);
    }

    const insKit = db.prepare('INSERT INTO asset_kits (id, name, target_role, description) VALUES (?, ?, ?, ?)');
    for (const k of payload.asset_kits) insKit.run(k.id, k.name, k.target_role, k.description);

    const insKitItem = db.prepare('INSERT INTO asset_kit_items (kit_id, category_id, recommended_spec, quantity) VALUES (?, ?, ?, ?)');
    for (const [kid, cid, spec, qty] of payload.asset_kit_items) insKitItem.run(kid, cid, spec, qty);

    const insLic = db.prepare('INSERT INTO software_licenses (id, name, vendor, license_type, total_seats, cost_per_seat_paise, total_cost_paise, renewal_date, license_key_enc, license_key_masked, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const l of payload.software_licenses) {
      insLic.run(
        l.id, l.name, l.vendor, l.license_type, l.total_seats, l.cost_per_seat_paise,
        l.cost_per_seat_paise * l.total_seats, l.renewal_date, encryptField(l.key_plain),
        `XXXX-XXXX-${l.key_plain.slice(-4)}`, 'Active'
      );
    }

    const insLA = db.prepare('INSERT OR IGNORE INTO license_assignments (license_id, employee_id, assigned_at, assigned_by, status) VALUES (?, ?, ?, ?, ?)');
    for (const la of payload.license_assignments) insLA.run(la.license_id, la.employee_id, la.assigned_at, la.assigned_by, la.status);

    const insSA = db.prepare('INSERT INTO system_access (employee_id, system_name, account_identifier, access_level, granted_at, granted_by, revoked_at, revoked_by, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const sa of payload.system_access) insSA.run(sa.employee_id, sa.system_name, sa.account_identifier, sa.access_level, sa.granted_at, sa.granted_by, sa.revoked_at, sa.revoked_by, sa.status);

    const insHol = db.prepare('INSERT INTO holidays (holiday_date, name, holiday_type) VALUES (?, ?, ?)');
    for (const [hd, hn, ht] of payload.holidays) insHol.run(hd, hn, ht);

    const insLT = db.prepare('INSERT INTO leave_types (id, code, name, annual_quota, carry_forward_max, is_paid, color) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const lt of payload.leave_types) insLT.run(lt.id, lt.code, lt.name, lt.annual_quota, lt.carry_forward_max, lt.is_paid, lt.color);

    const insLB = db.prepare('INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending, balance) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const lb of payload.leave_balances) insLB.run(lb.employee_id, lb.leave_type_id, lb.year, lb.allocated, lb.used, lb.pending, lb.balance);

    const insLR = db.prepare('INSERT INTO leave_requests (employee_id, leave_type_id, from_date, to_date, days, is_half_day, reason, status, approver_id, approver_comment, actioned_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const lr of payload.leave_requests) insLR.run(lr.employee_id, lr.leave_type_id, lr.from_date, lr.to_date, lr.days, lr.is_half_day, lr.reason, lr.status, lr.approver_id, lr.approver_comment || null, lr.actioned_at || null);

    const insAtt = db.prepare('INSERT INTO attendance_records (employee_id, att_date, check_in, check_out, work_hours, overtime_hours, status, is_late, is_early_leave) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const at of payload.attendance_records) insAtt.run(at.employee_id, at.att_date, at.check_in, at.check_out, at.work_hours, at.overtime_hours, at.status, at.is_late, at.is_early_leave);

    const insReg = db.prepare('INSERT INTO regularisation_requests (employee_id, att_date, requested_in, requested_out, reason, status) VALUES (?, ?, ?, ?, ?, ?)');
    for (const rg of payload.regularisation_requests) insReg.run(rg.employee_id, rg.att_date, rg.requested_in, rg.requested_out, rg.reason, rg.status);

    const insSk = db.prepare('INSERT INTO employee_skills (employee_id, skill_name, category, proficiency, years_exp, is_primary) VALUES (?, ?, ?, ?, ?, ?)');
    for (const sk of payload.employee_skills) insSk.run(sk.employee_id, sk.skill_name, sk.category, sk.proficiency, sk.years_exp, sk.is_primary);

    const insCert = db.prepare('INSERT INTO employee_certifications (employee_id, name, issuer, issue_date, expiry_date, credential_id) VALUES (?, ?, ?, ?, ?, ?)');
    for (const ct of payload.employee_certifications) insCert.run(ct.employee_id, ct.name, ct.issuer, ct.issue_date, ct.expiry_date, ct.credential_id);

    const insProj = db.prepare('INSERT INTO projects (id, code, name, client_name, tech_stack, start_date, status, is_internal, manager_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const p of payload.projects) insProj.run(p.id, p.code, p.name, p.client_name, p.tech_stack, p.start_date, p.status, p.is_internal, p.manager_id);

    const insPA = db.prepare('INSERT INTO project_allocations (project_id, employee_id, role_in_project, allocation_pct, start_date, is_billable, is_current) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const pa of payload.project_allocations) insPA.run(pa.project_id, pa.employee_id, pa.role_in_project, pa.allocation_pct, pa.start_date, pa.is_billable, pa.is_current);

    const insPC = db.prepare('INSERT INTO performance_cycles (id, name, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)');
    for (const pc of payload.performance_cycles) insPC.run(pc.id, pc.name, pc.start_date, pc.end_date, pc.status);

    const insPRv = db.prepare('INSERT INTO performance_reviews (cycle_id, employee_id, reviewer_id, self_rating, self_comments, manager_rating, manager_comments, final_rating, promotion_recommended, recommended_hike_pct, status, submitted_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const rv of payload.performance_reviews) {
      insPRv.run(rv.cycle_id, rv.employee_id, rv.reviewer_id, rv.self_rating || null, rv.self_comments || null, rv.manager_rating || null, rv.manager_comments || null, rv.final_rating || null, rv.promotion_recommended || 0, rv.recommended_hike_pct || 0, rv.status, rv.submitted_at || null, rv.completed_at || null);
    }

    const insGoal = db.prepare('INSERT INTO goals (cycle_id, employee_id, title, description, weightage, progress_pct, target_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const g of payload.goals) insGoal.run(g.cycle_id, g.employee_id, g.title, g.description, g.weightage, g.progress_pct, g.target_date, g.status);

    const ins1on1 = db.prepare('INSERT INTO one_on_one_notes (employee_id, manager_id, meeting_date, notes, action_items) VALUES (?, ?, ?, ?, ?)');
    for (const n of payload.one_on_one_notes) ins1on1.run(n.employee_id, n.manager_id, n.meeting_date, n.notes, n.action_items);

    const insTr = db.prepare('INSERT INTO trainings (id, title, category, instructor, duration_hours, is_mandatory) VALUES (?, ?, ?, ?, ?, ?)');
    for (const tr of payload.trainings) insTr.run(tr.id, tr.title, tr.category, tr.instructor, tr.duration_hours, tr.is_mandatory);

    const insTE = db.prepare('INSERT INTO training_enrollments (training_id, employee_id, enrolled_at, due_date, completed_at, score, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const te of payload.training_enrollments) insTE.run(te.training_id, te.employee_id, te.enrolled_at, te.due_date, te.completed_at, te.score, te.status);

    const insOTmp = db.prepare('INSERT INTO onboarding_templates (name, task_title, owner_role, due_days_offset, sort_order) VALUES (?, ?, ?, ?, ?)');
    for (const [nm, tt, orole, off, ord] of payload.onboarding_templates) insOTmp.run(nm, tt, orole, off, ord);

    const insOTsk = db.prepare('INSERT INTO onboarding_tasks (employee_id, task_title, owner_role, due_date, is_completed, completed_at) VALUES (?, ?, ?, ?, ?, ?)');
    for (const ot of payload.onboarding_tasks) insOTsk.run(ot.employee_id, ot.task_title, ot.owner_role, ot.due_date, ot.is_completed, ot.completed_at);

    const insOff = db.prepare('INSERT INTO offboarding_records (employee_id, resignation_date, notice_period_days, last_working_day, exit_interview_done, kt_completed, assets_returned, access_revoked, fnf_settled, fnf_amount_paise, relieving_letter_issued, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const ob of payload.offboarding_records) insOff.run(ob.employee_id, ob.resignation_date, ob.notice_period_days, ob.last_working_day, ob.exit_interview_done, ob.kt_completed, ob.assets_returned, ob.access_revoked, ob.fnf_settled, ob.fnf_amount_paise, ob.relieving_letter_issued, ob.status);

    const insDoc = db.prepare('INSERT INTO employee_documents (employee_id, doc_type, title, file_path, file_name, mime_type, file_size, uploaded_by, expiry_date, is_verified, verified_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const d of payload.employee_documents) insDoc.run(d.employee_id, d.doc_type, d.title, d.file_path, d.file_name, d.mime_type, d.file_size, d.uploaded_by, d.expiry_date, d.is_verified, d.verified_by);

    const insAnn = db.prepare('INSERT INTO announcements (title, content, category, priority, pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)');
    for (const a of payload.announcements) insAnn.run(a.title, a.content, a.category, a.priority, a.pinned, a.published_by);

    const insPol = db.prepare('INSERT INTO policies (id, title, category, version, effective_date, content) VALUES (?, ?, ?, ?, ?, ?)');
    for (const p of payload.policies) insPol.run(p.id, p.title, p.category, p.version, p.effective_date, p.content);

    const insPAck = db.prepare('INSERT INTO policy_acknowledgements (policy_id, employee_id) VALUES (?, ?)');
    for (const pa of payload.policy_acknowledgements) insPAck.run(pa.policy_id, pa.employee_id);

    const insAud = db.prepare('INSERT INTO audit_logs (user_id, user_email, action, entity_type, entity_id, old_values, new_values, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const al of payload.audit_logs) insAud.run(al.user_id, al.user_email, al.action, al.entity_type, al.entity_id, al.old_values, al.new_values, al.ip_address, al.created_at);

    const insNotif = db.prepare('INSERT INTO notifications (user_id, title, message, notif_type, link, is_read) VALUES (?, ?, ?, ?, ?, ?)');
    for (const n of payload.notifications) insNotif.run(n.user_id, n.title, n.message, n.notif_type, n.link, n.is_read);

    const insSet = db.prepare('INSERT INTO settings (key, value, description) VALUES (?, ?, ?)');
    for (const [k, v, desc] of payload.settings) insSet.run(k, v, desc);
  });

  insertAll();
  logger.info(`Seeded TechNova IT-EMS: ${payload.employees.length} employees, ${payload.assets.length} assets, ${payload.payslips.length} payslips.`);
  return {
    seeded: true,
    employees: payload.employees.length,
    assets: payload.assets.length,
    payslips: payload.payslips.length,
    attendance: payload.attendance_records.length,
  };
}

if (require.main === module) {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
  const force = process.argv.includes('--reset');
  const result = seedDatabase({ force });
  console.log('Seed Result:', result);
  console.log('\nDemo Logins:');
  console.log('  Super Admin : admin@technova.com    / Admin@123');
  console.log('  HR          : hr@technova.com       / Hr@12345');
  console.log('  IT Admin    : it@technova.com       / It@12345');
  console.log('  Manager     : manager@technova.com  / Manager@123');
  console.log('  Employee    : employee@technova.com / Employee@123  (Riya Patel EMP-0007)');
}

module.exports = { seedDatabase };
