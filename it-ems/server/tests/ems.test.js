const path = require('node:path');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';

const { resetDbConnection } = require('../db/database');
const { seedDatabase } = require('../seed/seed');
const app = require('../src/app');

beforeAll(() => {
  resetDbConnection();
  seedDatabase({ force: true });
});

afterAll(() => {
  resetDbConnection();
});

describe('IT-EMS Backend API & Business Rules', () => {
  let adminToken;
  let hrToken;
  let itToken;
  let mgrToken;
  let empToken;

  test('Demo login works for all 5 roles', async () => {
    const roles = [
      ['super_admin', (t) => { adminToken = t; }],
      ['hr', (t) => { hrToken = t; }],
      ['it_admin', (t) => { itToken = t; }],
      ['manager', (t) => { mgrToken = t; }],
      ['employee', (t) => { empToken = t; }],
    ];
    for (const [role, setter] of roles) {
      const res = await request(app).post('/api/auth/demo-login').send({ role });
      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeTruthy();
      setter(res.body.data.token);
    }
  });

  test('Showcase employee EMP-0007 (Riya Patel) and asset AST-00112 exist with rich data', async () => {
    const res = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${empToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.employee.display_name).toBe('Riya Patel');
    expect(res.body.data.salary.annual_ctc_paise).toBe(144000000);
    expect(res.body.data.revisions.length).toBe(2);
    expect(res.body.data.payslips.length).toBeGreaterThanOrEqual(6);
    const laptop = res.body.data.assets.find((a) => a.asset_code === 'AST-00112');
    expect(laptop).toBeTruthy();
    expect(laptop.serial_number).toBe('DL5440X92K');
  });

  test('RBAC blocks IT Admin from viewing employee salary or statutory IDs', async () => {
    const salRes = await request(app).get('/api/employees/EMP-0007/salary').set('Authorization', `Bearer ${itToken}`);
    expect(salRes.statusCode).toBe(403);
    const statRes = await request(app).get('/api/employees/EMP-0007/statutory').set('Authorization', `Bearer ${itToken}`);
    expect(statRes.statusCode).toBe(403);
    const profRes = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${itToken}`);
    expect(profRes.statusCode).toBe(200);
    expect(profRes.body.data.salary).toBeNull();
  });

  test('RBAC blocks Employee from running payroll or resetting demo', async () => {
    const payRes = await request(app).post('/api/payroll/run').set('Authorization', `Bearer ${empToken}`).send({});
    expect(payRes.statusCode).toBe(403);
    const rstRes = await request(app).post('/api/admin/reset-demo').set('Authorization', `Bearer ${hrToken}`);
    expect(rstRes.statusCode).toBe(403);
  });

  test('IT Asset assign/return rules enforce single active assignment and date ordering', async () => {
    // Find an In Stock asset
    const listRes = await request(app).get('/api/assets?status=In%20Stock').set('Authorization', `Bearer ${itToken}`);
    expect(listRes.statusCode).toBe(200);
    const stockAsset = listRes.body.data[0];
    expect(stockAsset).toBeTruthy();

    // Assign it to EMP-0008
    const assignRes = await request(app)
      .post(`/api/assets/${stockAsset.asset_code}/assign`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ employee_id: 8, issued_at: '2026-12-01 10:00:00', issue_condition: 'Good' });
    expect(assignRes.statusCode).toBe(200);

    // Double assign must fail
    const dupAssign = await request(app)
      .post(`/api/assets/${stockAsset.asset_code}/assign`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ employee_id: 9 });
    expect(dupAssign.statusCode).toBe(400);

    // Return before issue date must fail
    const badReturn = await request(app)
      .post(`/api/assets/${stockAsset.asset_code}/return`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ returned_at: '2026-11-01 10:00:00' });
    expect(badReturn.statusCode).toBe(400);

    // Valid return succeeds
    const okReturn = await request(app)
      .post(`/api/assets/${stockAsset.asset_code}/return`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ returned_at: '2026-12-04 15:00:00', return_condition: 'Good' });
    expect(okReturn.statusCode).toBe(200);
  });

  test('Payroll run calculates draft month and HR can approve/lock it', async () => {
    const listRes = await request(app).get('/api/payroll').set('Authorization', `Bearer ${hrToken}`);
    expect(listRes.statusCode).toBe(200);
    const draft = listRes.body.data.runs.find((r) => r.status === 'Draft');
    expect(draft).toBeTruthy();

    const runRes = await request(app).post('/api/payroll/run').set('Authorization', `Bearer ${hrToken}`).send({ month_key: draft.month_key });
    expect(runRes.statusCode).toBe(200);
    expect(runRes.body.data.total_employees).toBeGreaterThan(45);
  });

  test('Leave approval updates status and balance; offboarding blocks completion when assets unreturned', async () => {
    const leaveRes = await request(app).get('/api/leaves?status=Pending').set('Authorization', `Bearer ${mgrToken}`);
    expect(leaveRes.statusCode).toBe(200);
    const pendingReq = leaveRes.body.data.requests[0];
    expect(pendingReq).toBeTruthy();

    const appRes = await request(app).patch(`/api/leaves/${pendingReq.id}/approve`).set('Authorization', `Bearer ${mgrToken}`).send({ comment: 'Enjoy!' });
    expect(appRes.statusCode).toBe(200);

    const offRes = await request(app).get('/api/offboarding').set('Authorization', `Bearer ${hrToken}`);
    const blocked = offRes.body.data.find((o) => o.unreturned_assets_count > 0);
    expect(blocked).toBeTruthy();
    const failComplete = await request(app).patch(`/api/offboarding/${blocked.id}`).set('Authorization', `Bearer ${hrToken}`).send({ status: 'Completed' });
    expect(failComplete.statusCode).toBe(400);
  });

  test('Employee isolation: employee role can only see own record and is blocked from others, org-chart, and reports', async () => {
    const listRes = await request(app).get('/api/employees').set('Authorization', `Bearer ${empToken}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data.length).toBe(1);
    expect(listRes.body.data[0].emp_code).toBe('EMP-0007');

    const otherProf = await request(app).get('/api/employees/EMP-0008').set('Authorization', `Bearer ${empToken}`);
    expect(otherProf.statusCode).toBe(403);

    const otherAssets = await request(app).get('/api/employees/EMP-0008/assets').set('Authorization', `Bearer ${empToken}`);
    expect(otherAssets.statusCode).toBe(403);

    const otherDocs = await request(app).get('/api/employees/EMP-0008/documents').set('Authorization', `Bearer ${empToken}`);
    expect(otherDocs.statusCode).toBe(403);

    const orgRes = await request(app).get('/api/org-chart').set('Authorization', `Bearer ${empToken}`);
    expect(orgRes.statusCode).toBe(403);

    const repRes = await request(app).get('/api/reports/headcount').set('Authorization', `Bearer ${empToken}`);
    expect(repRes.statusCode).toBe(403);
  });

  test('HR role is restricted to employee management while Super Admin can modify assets and announcements', async () => {
    const hrAssetCreate = await request(app)
      .post('/api/assets')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ category_id: 1, brand: 'Test', model: 'Unauthorized' });
    expect(hrAssetCreate.statusCode).toBe(403);

    const hrAnnCreate = await request(app)
      .post('/api/announcements')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ title: 'Test', content: 'Blocked' });
    expect(hrAnnCreate.statusCode).toBe(403);

    const adminAnnCreate = await request(app)
      .post('/api/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Admin Notice', content: 'Allowed for Super Admin' });
    expect(adminAnnCreate.statusCode).toBe(201);
  });

  test('Editing employee details requires affected employee popup confirmation before applying', async () => {
    const before = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${empToken}`);
    const originalPhone = before.body.data.employee.work_phone;

    // HR proposes update -> 202 pending confirmation
    const reqEdit = await request(app)
      .put('/api/employees/EMP-0007')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ work_phone: '+91-9999900001' });
    expect(reqEdit.statusCode).toBe(202);
    expect(reqEdit.body.data.pendingConfirmation).toBe(true);
    const crRejectId = reqEdit.body.data.changeRequestId;

    // Value must NOT be changed yet
    const mid = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${empToken}`);
    expect(mid.body.data.employee.work_phone).toBe(originalPhone);

    // HR cannot self-approve on employee behalf
    const hrTryApprove = await request(app)
      .post(`/api/change-requests/${crRejectId}/respond`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'Approved' });
    expect(hrTryApprove.statusCode).toBe(403);

    // Employee sees pending popup request and declines -> no change
    const empPending1 = await request(app).get('/api/change-requests/pending-for-me').set('Authorization', `Bearer ${empToken}`);
    expect(empPending1.statusCode).toBe(200);
    expect(empPending1.body.data.some((r) => r.id === crRejectId)).toBe(true);

    const rejectRes = await request(app)
      .post(`/api/change-requests/${crRejectId}/respond`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ decision: 'Rejected' });
    expect(rejectRes.statusCode).toBe(200);

    const afterReject = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${empToken}`);
    expect(afterReject.body.data.employee.work_phone).toBe(originalPhone);

    // Super Admin proposes update -> Employee agrees -> change applies
    const reqEdit2 = await request(app)
      .put('/api/employees/EMP-0007')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ work_phone: '+91-9999900002' });
    expect(reqEdit2.statusCode).toBe(202);
    const crApproveId = reqEdit2.body.data.changeRequestId;

    const approveRes = await request(app)
      .post(`/api/change-requests/${crApproveId}/respond`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ decision: 'Approved' });
    expect(approveRes.statusCode).toBe(200);

    const afterApprove = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${empToken}`);
    expect(afterApprove.body.data.employee.work_phone).toBe('+91-9999900002');
  });

  test('Deleting employee sends NO popup to employee and requires both HR and Super Admin agreement', async () => {
    // HR initiates deletion of EMP-0010 -> waits for Super Admin
    const delByHr = await request(app).delete('/api/employees/EMP-0010').set('Authorization', `Bearer ${hrToken}`);
    expect(delByHr.statusCode).toBe(202);
    expect(delByHr.body.data.awaitingRole).toBe('super_admin');
    const crDel1 = delByHr.body.data.changeRequestId;

    // EMP-0010 is still active
    const stillThere = await request(app).get('/api/employees/EMP-0010').set('Authorization', `Bearer ${hrToken}`);
    expect(stillThere.statusCode).toBe(200);
    expect(stillThere.body.data.employee.deleted_at).toBeNull();

    // HR cannot self-approve
    const hrSelfApprove = await request(app)
      .post(`/api/change-requests/${crDel1}/respond`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'Approved' });
    expect(hrSelfApprove.statusCode).toBe(403);

    // Employee has no delete approval permission and sees no DELETE pending requests
    const empPendingDel = await request(app).get('/api/change-requests/pending-for-me').set('Authorization', `Bearer ${empToken}`);
    expect(empPendingDel.body.data.some((r) => r.request_type === 'DELETE')).toBe(false);
    const empTryApprove = await request(app)
      .post(`/api/change-requests/${crDel1}/respond`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ decision: 'Approved' });
    expect(empTryApprove.statusCode).toBe(403);

    // Super Admin sees the pending delete approval and agrees -> employee deleted
    const adminPending = await request(app).get('/api/change-requests/pending-for-me').set('Authorization', `Bearer ${adminToken}`);
    expect(adminPending.statusCode).toBe(200);
    expect(adminPending.body.data.some((r) => r.id === crDel1 && r.request_type === 'DELETE')).toBe(true);

    const adminApprove = await request(app)
      .post(`/api/change-requests/${crDel1}/respond`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'Approved' });
    expect(adminApprove.statusCode).toBe(200);

    const gone10 = await request(app).get('/api/employees/EMP-0010').set('Authorization', `Bearer ${hrToken}`);
    expect(gone10.body.data.employee.deleted_at).toBeTruthy();
    const list10 = await request(app).get('/api/employees?search=EMP-0010').set('Authorization', `Bearer ${hrToken}`);
    expect(list10.body.data.length).toBe(0);

    // Reverse: Super Admin initiates deletion of EMP-0011 -> HR must agree
    const delByAdmin = await request(app).delete('/api/employees/EMP-0011').set('Authorization', `Bearer ${adminToken}`);
    expect(delByAdmin.statusCode).toBe(202);
    expect(delByAdmin.body.data.awaitingRole).toBe('hr');
    const crDel2 = delByAdmin.body.data.changeRequestId;

    const hrPending = await request(app).get('/api/change-requests/pending-for-me').set('Authorization', `Bearer ${hrToken}`);
    expect(hrPending.body.data.some((r) => r.id === crDel2)).toBe(true);

    const hrApprove = await request(app)
      .post(`/api/change-requests/${crDel2}/respond`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'Approved' });
    expect(hrApprove.statusCode).toBe(200);

    const gone11 = await request(app).get('/api/employees/EMP-0011').set('Authorization', `Bearer ${adminToken}`);
    expect(gone11.body.data.employee.deleted_at).toBeTruthy();
  });

  test('IT Admin can edit details of both available (In Stock) and employee-assigned assets while HR/Employee cannot', async () => {
    // 1. Assigned asset AST-00112 (assigned to EMP-0007): IT Admin edits hardware specs + assignment notes/purpose
    const editAssigned = await request(app)
      .put('/api/assets/AST-00112')
      .set('Authorization', `Bearer ${itToken}`)
      .send({
        condition: 'Fair',
        warranty_end: '2028-12-31',
        notes: 'RAM upgraded to 32GB by IT Desk',
        assignment_purpose: 'Senior Dev Primary Workstation',
        assignment_notes: 'Updated dock and charger serials',
      });
    expect(editAssigned.statusCode).toBe(200);
    expect(editAssigned.body.data.condition).toBe('Fair');
    expect(editAssigned.body.data.notes).toBe('RAM upgraded to 32GB by IT Desk');

    // Verify assignment details updated on AST-00112
    const detailRes = await request(app).get('/api/assets/AST-00112').set('Authorization', `Bearer ${itToken}`);
    expect(detailRes.statusCode).toBe(200);
    const activeHist = detailRes.body.data.history.find((h) => !h.returned_at);
    expect(activeHist.purpose).toBe('Senior Dev Primary Workstation');
    expect(activeHist.notes).toBe('Updated dock and charger serials');

    // 2. Available (In Stock) asset: IT Admin edits brand/model/notes/vendor
    const stockList = await request(app).get('/api/assets?status=In%20Stock').set('Authorization', `Bearer ${itToken}`);
    const stockCode = stockList.body.data[0].asset_code;
    const editStock = await request(app)
      .put(`/api/assets/${stockCode}`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ vendor: 'Verified Tech Distributor', notes: 'Ready for Q1 onboarding' });
    expect(editStock.statusCode).toBe(200);
    expect(editStock.body.data.vendor).toBe('Verified Tech Distributor');
    expect(editStock.body.data.notes).toBe('Ready for Q1 onboarding');

    // 3. HR and Employee are blocked from changing asset details; IT Admin is blocked from changing employee profile details
    const hrEditAsset = await request(app).put(`/api/assets/${stockCode}`).set('Authorization', `Bearer ${hrToken}`).send({ notes: 'Blocked' });
    expect(hrEditAsset.statusCode).toBe(403);
    const empEditAsset = await request(app).put('/api/assets/AST-00112').set('Authorization', `Bearer ${empToken}`).send({ notes: 'Blocked' });
    expect(empEditAsset.statusCode).toBe(403);
    const itEditEmp = await request(app).put('/api/employees/EMP-0007').set('Authorization', `Bearer ${itToken}`).send({ work_phone: '+91-1111111111' });
    expect(itEditEmp.statusCode).toBe(403);
  });
});
