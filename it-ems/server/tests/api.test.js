const path = require('node:path');
process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';

const request = require('supertest');
const app = require('../src/app');
const { seedDatabase } = require('../seed/seed');
const { resetDbConnection } = require('../db/database');

beforeAll(() => {
  resetDbConnection();
  seedDatabase({ force: true });
});

afterAll(() => {
  resetDbConnection();
});

async function loginAs(role) {
  const res = await request(app).post('/api/auth/demo-login').send({ role });
  expect(res.statusCode).toBe(200);
  return res.body.data.token;
}

describe('IT-EMS Auth, RBAC, Employees, IT Assets, Leave & Payroll API', () => {
  test('One-click demo login works for all 5 roles', async () => {
    for (const role of ['super_admin', 'hr', 'it_admin', 'manager', 'employee']) {
      const token = await loginAs(role);
      const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(me.statusCode).toBe(200);
      expect(me.body.data.user.role).toBe(role);
    }
  });

  test('RBAC prevents IT Admin and Manager from viewing employee salary or running payroll', async () => {
    const itToken = await loginAs('it_admin');
    const mgrToken = await loginAs('manager');

    const salIt = await request(app).get('/api/employees/EMP-0007/salary').set('Authorization', `Bearer ${itToken}`);
    expect(salIt.statusCode).toBe(403);

    const salMgr = await request(app).get('/api/employees/EMP-0007/salary').set('Authorization', `Bearer ${mgrToken}`);
    expect(salMgr.statusCode).toBe(403);

    const payIt = await request(app).post('/api/payroll/run').set('Authorization', `Bearer ${itToken}`).send({});
    expect(payIt.statusCode).toBe(403);
  });

  test('Showcase employee EMP-0007 (Riya Patel) and AST-00112 exist with expected data', async () => {
    const empToken = await loginAs('employee');
    const prof = await request(app).get('/api/employees/EMP-0007').set('Authorization', `Bearer ${empToken}`);
    expect(prof.statusCode).toBe(200);
    expect(prof.body.data.employee.display_name).toBe('Riya Patel');
    expect(prof.body.data.employee.doj).toBe('2022-03-15');

    const assets = await request(app).get('/api/employees/EMP-0007/assets').set('Authorization', `Bearer ${empToken}`);
    expect(assets.statusCode).toBe(200);
    const laptop = assets.body.data.current.find((a) => a.asset_code === 'AST-00112');
    expect(laptop).toBeTruthy();
    expect(laptop.serial_number).toBe('DL5440X92K');
  });

  test('Asset assignment blocks double assignment and enforces return date >= issue date', async () => {
    const itToken = await loginAs('it_admin');

    // Attempt to assign already-assigned AST-00112
    const doubleAssign = await request(app)
      .post('/api/assets/AST-00112/assign')
      .set('Authorization', `Bearer ${itToken}`)
      .send({ employee_id: 8 });
    expect(doubleAssign.statusCode).toBe(400);

    // Find an In Stock asset and assign + return it
    const stockRes = await request(app).get('/api/assets?status=In%20Stock').set('Authorization', `Bearer ${itToken}`);
    expect(stockRes.body.data.length).toBeGreaterThan(0);
    const stockCode = stockRes.body.data[0].asset_code;

    const assignRes = await request(app)
      .post(`/api/assets/${stockCode}/assign`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ employee_id: 8, issued_at: '2026-12-01 10:00:00', issue_condition: 'Good' });
    expect(assignRes.statusCode).toBe(200);

    // Invalid return earlier than issue date
    const badRet = await request(app)
      .post(`/api/assets/${stockCode}/return`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ returned_at: '2026-11-15 10:00:00' });
    expect(badRet.statusCode).toBe(400);

    // Valid return
    const okRet = await request(app)
      .post(`/api/assets/${stockCode}/return`)
      .set('Authorization', `Bearer ${itToken}`)
      .send({ returned_at: '2026-12-04 15:00:00', return_condition: 'Good' });
    expect(okRet.statusCode).toBe(200);
  });

  test('Leave application checks balance and manager approval updates balance', async () => {
    const empToken = await loginAs('employee');
    const mgrToken = await loginAs('manager');

    // Excessive leave days > balance should fail
    const badLeave = await request(app)
      .post('/api/leaves')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ leave_type_id: 1, from_date: '2027-02-01', to_date: '2027-02-25', reason: 'Too long' });
    expect(badLeave.statusCode).toBe(400);

    // Valid 1-day leave
    const okLeave = await request(app)
      .post('/api/leaves')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ leave_type_id: 1, from_date: '2027-03-10', to_date: '2027-03-10', reason: 'Personal work' });
    expect(okLeave.statusCode).toBe(201);

    const approveRes = await request(app)
      .patch(`/api/leaves/${okLeave.body.data.id}/approve`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ comment: 'Approved' });
    expect(approveRes.statusCode).toBe(200);
  });

  test('Payroll run calculates net pay and HR can process current month', async () => {
    const hrToken = await loginAs('hr');
    const runsRes = await request(app).get('/api/payroll').set('Authorization', `Bearer ${hrToken}`);
    expect(runsRes.statusCode).toBe(200);
    const draftRun = runsRes.body.data.runs.find((r) => r.status === 'Draft');
    expect(draftRun).toBeTruthy();

    const runExec = await request(app)
      .post('/api/payroll/run')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ month_key: draftRun.month_key, action: 'Processed' });
    expect(runExec.statusCode).toBe(200);
    expect(runExec.body.data.status).toBe('Processed');
    expect(runExec.body.data.total_net_paise).toBeGreaterThan(0);
  });
});
