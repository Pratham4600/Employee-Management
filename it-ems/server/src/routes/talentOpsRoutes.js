const express = require('express');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');

const router = express.Router();
router.use(authenticate);

// PERFORMANCE
router.get('/performance/cycles', (req, res) => {
  const db = getDb();
  return ok(res, db.prepare('SELECT * FROM performance_cycles ORDER BY id DESC').all());
});

router.get('/performance/reviews', (req, res) => {
  const db = getDb();
  const role = req.user.role_name;
  const empId = req.user.employee_id;
  let where = [];
  let params = [];
  if (role === 'employee') {
    where.push('pr.employee_id = ?');
    params.push(empId);
  } else if (role === 'manager') {
    where.push('(e.reporting_manager_id = ? OR pr.employee_id = ?)');
    params.push(empId, empId);
  }
  if (req.query.cycle_id) {
    where.push('pr.cycle_id = ?');
    params.push(Number(req.query.cycle_id));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT pr.*, pc.name AS cycle_name, pc.status AS cycle_status,
           e.emp_code, e.display_name, d.name AS department_name, g.title AS designation_title,
           rv.display_name AS reviewer_name
    FROM performance_reviews pr
    JOIN performance_cycles pc ON pc.id = pr.cycle_id
    JOIN employees e ON e.id = pr.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations g ON g.id = e.designation_id
    LEFT JOIN employees rv ON rv.id = pr.reviewer_id
    ${whereSql}
    ORDER BY pr.cycle_id DESC, e.emp_code ASC
  `).all(...params);
  return ok(res, rows);
});

router.post('/performance/reviews/:id/submit', (req, res) => {
  const db = getDb();
  const rev = db.prepare('SELECT * FROM performance_reviews WHERE id = ?').get(Number(req.params.id));
  if (!rev) return fail(res, 'Review not found', 404);
  const { self_rating, self_comments, manager_rating, manager_comments, promotion_recommended = 0, recommended_hike_pct = 0 } = req.body || {};
  const isManagerOrHr = ['super_admin', 'hr', 'manager'].includes(req.user.role_name) && Number(req.user.employee_id) !== rev.employee_id;

  if (isManagerOrHr && manager_rating !== undefined) {
    db.prepare(`
      UPDATE performance_reviews
      SET manager_rating = ?, manager_comments = ?, final_rating = ?, promotion_recommended = ?, recommended_hike_pct = ?, status = 'Completed', completed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(Number(manager_rating), manager_comments || '', Number(manager_rating), promotion_recommended ? 1 : 0, Number(recommended_hike_pct), rev.id);
  } else {
    db.prepare(`
      UPDATE performance_reviews
      SET self_rating = ?, self_comments = ?, status = 'Self Submitted', submitted_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(Number(self_rating || 4), self_comments || '', rev.id);
  }
  return ok(res, null, 'Performance review saved');
});

router.get('/goals', (req, res) => {
  const db = getDb();
  const role = req.user.role_name;
  const rows = ['super_admin', 'hr'].includes(role)
    ? db.prepare('SELECT g.*, e.emp_code, e.display_name FROM goals g JOIN employees e ON e.id = g.employee_id ORDER BY g.id DESC LIMIT 80').all()
    : db.prepare('SELECT g.*, e.emp_code, e.display_name FROM goals g JOIN employees e ON e.id = g.employee_id WHERE g.employee_id = ? OR e.reporting_manager_id = ?').all(req.user.employee_id, req.user.employee_id);
  return ok(res, rows);
});

router.post('/goals', (req, res) => {
  const { title, description = '', weightage = 25, target_date, employee_id } = req.body || {};
  if (!title) return fail(res, 'Goal title required', 400);
  const db = getDb();
  const r = db.prepare('INSERT INTO goals (cycle_id, employee_id, title, description, weightage, progress_pct, target_date, status) VALUES (2, ?, ?, ?, ?, 0, ?, ?)').run(
    Number(employee_id || req.user.employee_id), title, description, Number(weightage), target_date || null, 'In Progress'
  );
  return ok(res, { id: r.lastInsertRowid }, 'Goal added', 201);
});

router.get('/one-on-ones', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT n.*, e.emp_code, e.display_name, m.display_name AS manager_name
    FROM one_on_one_notes n
    JOIN employees e ON e.id = n.employee_id
    JOIN employees m ON m.id = n.manager_id
    WHERE n.employee_id = ? OR n.manager_id = ? OR ? IN ('super_admin','hr')
    ORDER BY n.meeting_date DESC
  `).all(req.user.employee_id || -1, req.user.employee_id || -1, req.user.role_name);
  return ok(res, rows);
});

// TRAININGS
router.get('/trainings', (req, res) => {
  const db = getDb();
  const courses = db.prepare(`
    SELECT t.*,
      (SELECT COUNT(*) FROM training_enrollments te WHERE te.training_id = t.id) AS enrolled_count,
      (SELECT COUNT(*) FROM training_enrollments te WHERE te.training_id = t.id AND te.status = 'Completed') AS completed_count
    FROM trainings t ORDER BY t.id ASC
  `).all();
  const myEnrollments = req.user.employee_id
    ? db.prepare(`
        SELECT te.*, t.title, t.category, t.instructor, t.duration_hours
        FROM training_enrollments te JOIN trainings t ON t.id = te.training_id
        WHERE te.employee_id = ?
      `).all(req.user.employee_id)
    : [];
  const allEnrollments = ['super_admin', 'hr', 'manager'].includes(req.user.role_name)
    ? db.prepare(`
        SELECT te.*, t.title, e.emp_code, e.display_name
        FROM training_enrollments te JOIN trainings t ON t.id = te.training_id JOIN employees e ON e.id = te.employee_id
        ORDER BY te.id DESC LIMIT 80
      `).all()
    : [];
  return ok(res, { courses, myEnrollments, allEnrollments });
});

router.post('/trainings/enroll', (req, res) => {
  const { training_id, employee_id } = req.body || {};
  const eid = Number(employee_id || req.user.employee_id);
  const db = getDb();
  try {
    db.prepare("INSERT INTO training_enrollments (training_id, employee_id, enrolled_at, due_date, status) VALUES (?, ?, date('now'), date('now', '+30 days'), 'Enrolled')").run(Number(training_id), eid);
  } catch {
    return fail(res, 'Already enrolled in this course', 409);
  }
  return ok(res, null, 'Enrolled in training', 201);
});

router.patch('/trainings/enrollments/:id', (req, res) => {
  const { status = 'Completed', score = 92 } = req.body || {};
  const db = getDb();
  db.prepare("UPDATE training_enrollments SET status = ?, score = ?, completed_at = CASE WHEN ? = 'Completed' THEN date('now') ELSE NULL END WHERE id = ?").run(
    status, Number(score), status, Number(req.params.id)
  );
  return ok(res, null, 'Training progress updated');
});

// ONBOARDING & OFFBOARDING
router.get('/onboarding', (req, res) => {
  const db = getDb();
  const tasks = db.prepare(`
    SELECT ot.*, e.emp_code, e.display_name, e.doj, d.name AS department_name
    FROM onboarding_tasks ot
    JOIN employees e ON e.id = ot.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    ORDER BY ot.employee_id ASC, ot.id ASC
  `).all();

  const grouped = {};
  for (const t of tasks) {
    if (!grouped[t.employee_id]) {
      grouped[t.employee_id] = {
        employee_id: t.employee_id,
        emp_code: t.emp_code,
        display_name: t.display_name,
        doj: t.doj,
        department_name: t.department_name,
        tasks: [],
        completed: 0,
        total: 0,
      };
    }
    grouped[t.employee_id].tasks.push(t);
    grouped[t.employee_id].total += 1;
    if (t.is_completed) grouped[t.employee_id].completed += 1;
  }
  const list = Object.values(grouped).map((g) => ({
    ...g,
    progress_pct: g.total ? Math.round((g.completed / g.total) * 100) : 0,
  }));
  return ok(res, list);
});

router.patch('/onboarding/tasks/:id', (req, res) => {
  const { is_completed } = req.body || {};
  const db = getDb();
  db.prepare('UPDATE onboarding_tasks SET is_completed = ?, completed_by = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?').run(
    is_completed ? 1 : 0, req.user.id, Number(req.params.id)
  );
  return ok(res, null, 'Onboarding task updated');
});

router.get('/offboarding', requireRole('super_admin', 'hr', 'it_admin'), (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT o.*, e.emp_code, e.display_name, e.status AS emp_status, d.name AS department_name,
      (SELECT COUNT(*) FROM assets a WHERE a.current_employee_id = e.id AND a.status = 'Assigned' AND a.deleted_at IS NULL) AS unreturned_assets_count,
      (SELECT COUNT(*) FROM system_access sa WHERE sa.employee_id = e.id AND sa.status = 'Active') AS active_access_count
    FROM offboarding_records o
    JOIN employees e ON e.id = o.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    ORDER BY o.id DESC
  `).all();
  return ok(res, rows);
});

router.patch('/offboarding/:id', requireRole('super_admin', 'hr', 'it_admin'), (req, res) => {
  const db = getDb();
  const rec = db.prepare('SELECT * FROM offboarding_records WHERE id = ?').get(Number(req.params.id));
  if (!rec) return fail(res, 'Offboarding record not found', 404);

  const unreturned = db.prepare("SELECT COUNT(*) AS c FROM assets WHERE current_employee_id = ? AND status = 'Assigned' AND deleted_at IS NULL").get(rec.employee_id).c;
  const activeAccess = db.prepare("SELECT COUNT(*) AS c FROM system_access WHERE employee_id = ? AND status = 'Active'").get(rec.employee_id).c;

  if (req.body.status === 'Completed') {
    if (unreturned > 0) {
      return fail(res, `Cannot complete offboarding: employee still holds ${unreturned} unreturned IT asset(s).`, 400);
    }
    if (activeAccess > 0) {
      return fail(res, `Cannot complete offboarding: ${activeAccess} active system access account(s) still need revocation.`, 400);
    }
  }

  const fields = ['exit_interview_done', 'kt_completed', 'assets_returned', 'access_revoked', 'fnf_settled', 'relieving_letter_issued', 'status'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      updates.push(`${f} = ?`);
      params.push(req.body[f]);
    }
  }
  if (updates.length) {
    params.push(rec.id);
    db.prepare(`UPDATE offboarding_records SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    logAudit({ user: req.user, action: 'UPDATE_OFFBOARDING', entityType: 'offboarding', entityId: rec.id, newValues: req.body, ip: req.ip });
  }
  return ok(res, null, 'Offboarding checklist updated');
});

// PROJECTS & BENCH
router.get('/projects', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT p.*, m.display_name AS manager_name,
      (SELECT COUNT(*) FROM project_allocations pa WHERE pa.project_id = p.id AND pa.is_current = 1) AS team_count
    FROM projects p LEFT JOIN employees m ON m.id = p.manager_id ORDER BY p.is_internal ASC, p.id ASC
  `).all();
  return ok(res, rows);
});

module.exports = router;
