const express = require('express');
const { getDb } = require('../../db/database');
const { authenticate } = require('../middlewares/auth');
const { requireRole } = require('../middlewares/rbac');
const { logAudit } = require('../services/auditService');
const { ok, fail } = require('../utils/response');

const router = express.Router();

// ==========================================
// ORG CHART & ORG METADATA
// ==========================================
router.get('/org-chart', authenticate, (req, res) => {
  const db = getDb();
  const nodes = db.prepare(`
    SELECT e.id, e.emp_code, e.display_name, e.reporting_manager_id, e.avatar_color, e.status, e.work_mode,
           d.name AS department_name, des.title AS designation_title
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations des ON des.id = e.designation_id
    WHERE e.deleted_at IS NULL AND e.status != 'Terminated'
    ORDER BY e.id ASC
  `).all();
  return ok(res, nodes);
});

router.get('/org/meta', authenticate, (req, res) => {
  const db = getDb();
  const departments = db.prepare(`
    SELECT d.*, (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.deleted_at IS NULL) AS employee_count
    FROM departments d WHERE d.deleted_at IS NULL ORDER BY d.name
  `).all();
  const designations = db.prepare(`
    SELECT des.*, d.name AS department_name,
           (SELECT COUNT(*) FROM employees e WHERE e.designation_id = des.id AND e.deleted_at IS NULL) AS employee_count
    FROM designations des LEFT JOIN departments d ON d.id = des.department_id
    WHERE des.deleted_at IS NULL ORDER BY des.level DESC, des.title
  `).all();
  const locations = db.prepare('SELECT * FROM locations WHERE deleted_at IS NULL').all();
  const shifts = db.prepare('SELECT * FROM shifts').all();
  const projects = db.prepare(`
    SELECT p.*, m.display_name AS manager_name,
           (SELECT COUNT(*) FROM project_allocations pa WHERE pa.project_id = p.id AND pa.is_current = 1) AS member_count
    FROM projects p LEFT JOIN employees m ON m.id = p.manager_id
  `).all();
  return ok(res, { departments, designations, locations, shifts, projects });
});

router.post('/org/departments', authenticate, requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const { code, name, cost_center = '', description = '' } = req.body || {};
  if (!code || !name) return fail(res, 'code and name required', 400);
  const info = db.prepare('INSERT INTO departments (code, name, cost_center, description) VALUES (?, ?, ?, ?)').run(code.toUpperCase(), name, cost_center, description);
  return ok(res, db.prepare('SELECT * FROM departments WHERE id = ?').get(info.lastInsertRowid), 'Department added', 201);
});

router.delete('/org/departments/:id', authenticate, requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const inUse = db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE department_id = ? AND deleted_at IS NULL').get(Number(req.params.id)).cnt;
  if (inUse > 0) return fail(res, `Cannot delete department in use by ${inUse} active employee(s)`, 409);
  db.prepare('UPDATE departments SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?').run(Number(req.params.id));
  return ok(res, { deleted: true }, 'Department deleted');
});

// ==========================================
// PERFORMANCE & TRAINING
// ==========================================
router.get('/performance', authenticate, (req, res) => {
  const db = getDb();
  const cycles = db.prepare('SELECT * FROM performance_cycles ORDER BY start_date DESC').all();
  const isMgrOrHr = ['super_admin', 'hr', 'manager'].includes(req.user.role_name);
  let reviews;
  if (['super_admin', 'hr'].includes(req.user.role_name)) {
    reviews = db.prepare(`
      SELECT pr.*, c.name AS cycle_name, e.emp_code, e.display_name, d.name AS department_name,
             r.display_name AS reviewer_name
      FROM performance_reviews pr
      JOIN performance_cycles c ON c.id = pr.cycle_id
      JOIN employees e ON e.id = pr.employee_id
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN employees r ON r.id = pr.reviewer_id
      ORDER BY pr.cycle_id DESC, e.emp_code ASC
    `).all();
  } else if (req.user.role_name === 'manager') {
    reviews = db.prepare(`
      SELECT pr.*, c.name AS cycle_name, e.emp_code, e.display_name, d.name AS department_name,
             r.display_name AS reviewer_name
      FROM performance_reviews pr
      JOIN performance_cycles c ON c.id = pr.cycle_id
      JOIN employees e ON e.id = pr.employee_id
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN employees r ON r.id = pr.reviewer_id
      WHERE pr.reviewer_id = ? OR pr.employee_id = ? OR e.reporting_manager_id = ?
      ORDER BY pr.cycle_id DESC
    `).all(req.user.employee_id, req.user.employee_id, req.user.employee_id);
  } else {
    reviews = db.prepare(`
      SELECT pr.*, c.name AS cycle_name, e.emp_code, e.display_name, r.display_name AS reviewer_name
      FROM performance_reviews pr
      JOIN performance_cycles c ON c.id = pr.cycle_id
      JOIN employees e ON e.id = pr.employee_id
      LEFT JOIN employees r ON r.id = pr.reviewer_id
      WHERE pr.employee_id = ?
      ORDER BY pr.cycle_id DESC
    `).all(req.user.employee_id);
  }

  const goals = db.prepare(`
    SELECT g.*, e.emp_code, e.display_name
    FROM goals g JOIN employees e ON e.id = g.employee_id
    WHERE (? = 1 OR g.employee_id = ? OR e.reporting_manager_id = ?)
    ORDER BY g.id DESC LIMIT 60
  `).all(isMgrOrHr ? 1 : 0, req.user.employee_id, req.user.employee_id);

  const oneOnOnes = db.prepare(`
    SELECT o.*, e.display_name AS employee_name, m.display_name AS manager_name
    FROM one_on_one_notes o
    JOIN employees e ON e.id = o.employee_id
    JOIN employees m ON m.id = o.manager_id
    WHERE o.employee_id = ? OR o.manager_id = ? OR ? IN ('super_admin','hr')
    ORDER BY o.meeting_date DESC
  `).all(req.user.employee_id, req.user.employee_id, req.user.role_name);

  return ok(res, { cycles, reviews, goals, oneOnOnes });
});

router.patch('/performance/reviews/:id', authenticate, (req, res) => {
  const db = getDb();
  const rev = db.prepare('SELECT * FROM performance_reviews WHERE id = ?').get(Number(req.params.id));
  if (!rev) return fail(res, 'Review not found', 404);
  const b = req.body || {};
  if (b.self_rating !== undefined && req.user.employee_id === rev.employee_id) {
    db.prepare("UPDATE performance_reviews SET self_rating = ?, self_comments = ?, status = 'Self Submitted', submitted_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(Number(b.self_rating), b.self_comments || '', rev.id);
  } else if (['super_admin', 'hr', 'manager'].includes(req.user.role_name)) {
    db.prepare("UPDATE performance_reviews SET manager_rating = ?, manager_comments = ?, final_rating = ?, promotion_recommended = ?, recommended_hike_pct = ?, status = 'Completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(Number(b.manager_rating), b.manager_comments || '', Number(b.final_rating || b.manager_rating), b.promotion_recommended ? 1 : 0, Number(b.recommended_hike_pct || 0), rev.id);
  } else {
    return fail(res, 'Not authorized to update this review', 403);
  }
  return ok(res, { updated: true }, 'Performance review saved');
});

router.get('/trainings', authenticate, (req, res) => {
  const db = getDb();
  const trainings = db.prepare(`
    SELECT t.*, (SELECT COUNT(*) FROM training_enrollments te WHERE te.training_id = t.id) AS enrolled_count,
           (SELECT COUNT(*) FROM training_enrollments te WHERE te.training_id = t.id AND te.status = 'Completed') AS completed_count
    FROM trainings t
  `).all();
  const enrollments = db.prepare(`
    SELECT te.*, t.title AS training_title, t.category, t.duration_hours, e.emp_code, e.display_name
    FROM training_enrollments te
    JOIN trainings t ON t.id = te.training_id
    JOIN employees e ON e.id = te.employee_id
    WHERE (? IN ('super_admin','hr','manager') OR te.employee_id = ?)
    ORDER BY te.id DESC
  `).all(req.user.role_name, req.user.employee_id);
  return ok(res, { trainings, enrollments });
});

router.patch('/trainings/enrollments/:id/complete', authenticate, (req, res) => {
  const db = getDb();
  db.prepare("UPDATE training_enrollments SET status = 'Completed', completed_at = CURRENT_TIMESTAMP, score = ? WHERE id = ?")
    .run(Number(req.body?.score || 92), Number(req.params.id));
  return ok(res, { completed: true }, 'Training marked completed');
});

// ==========================================
// ONBOARDING & OFFBOARDING
// ==========================================
router.get('/onboarding-offboarding', authenticate, (req, res) => {
  const db = getDb();
  const tasks = db.prepare(`
    SELECT ot.*, e.emp_code, e.display_name, e.doj, d.name AS department_name
    FROM onboarding_tasks ot
    JOIN employees e ON e.id = ot.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    ORDER BY ot.employee_id, ot.id
  `).all();

  const offboarding = db.prepare(`
    SELECT ob.*, e.emp_code, e.display_name, e.status AS employee_status, d.name AS department_name,
           (SELECT COUNT(*) FROM assets a WHERE a.current_employee_id = e.id AND a.deleted_at IS NULL) AS unreturned_assets_count,
           (SELECT COUNT(*) FROM system_access sa WHERE sa.employee_id = e.id AND sa.status = 'Active') AS active_access_count
    FROM offboarding_records ob
    JOIN employees e ON e.id = ob.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    ORDER BY ob.id DESC
  `).all();

  return ok(res, { onboardingTasks: tasks, offboarding });
});

router.patch('/onboarding-tasks/:id/toggle', authenticate, requireRole('super_admin', 'hr', 'it_admin', 'manager'), (req, res) => {
  const db = getDb();
  const task = db.prepare('SELECT * FROM onboarding_tasks WHERE id = ?').get(Number(req.params.id));
  if (!task) return fail(res, 'Task not found', 404);
  const nextVal = task.is_completed ? 0 : 1;
  db.prepare('UPDATE onboarding_tasks SET is_completed = ?, completed_by = ?, completed_at = CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id = ?')
    .run(nextVal, req.user.id, nextVal, task.id);
  return ok(res, { is_completed: nextVal }, 'Onboarding task updated');
});

router.patch('/offboarding/:id/complete', authenticate, requireRole('super_admin', 'hr'), (req, res) => {
  const db = getDb();
  const ob = db.prepare('SELECT * FROM offboarding_records WHERE id = ?').get(Number(req.params.id));
  if (!ob) return fail(res, 'Offboarding record not found', 404);

  const unreturned = db.prepare('SELECT asset_code FROM assets WHERE current_employee_id = ? AND deleted_at IS NULL').all(ob.employee_id);
  if (unreturned.length > 0) {
    return fail(res, `Cannot complete offboarding: employee still holds ${unreturned.length} unreturned asset(s) (${unreturned.map((a) => a.asset_code).join(', ')})`, 400);
  }
  const activeAccess = db.prepare("SELECT COUNT(*) AS cnt FROM system_access WHERE employee_id = ? AND status = 'Active'").get(ob.employee_id).cnt;
  if (activeAccess > 0) {
    return fail(res, `Cannot complete offboarding: ${activeAccess} active system access account(s) must be revoked by IT Admin first`, 400);
  }
  db.prepare("UPDATE offboarding_records SET status = 'Completed', assets_returned = 1, access_revoked = 1, fnf_settled = 1, relieving_letter_issued = 1, completed_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(ob.id);
  logAudit({ user: req.user, action: 'COMPLETE_OFFBOARDING', entityType: 'offboarding', entityId: ob.id, ip: req.ip });
  return ok(res, { status: 'Completed' }, 'Offboarding completed');
});

// ==========================================
// ANNOUNCEMENTS, POLICIES, NOTIFICATIONS
// ==========================================
router.get('/announcements', authenticate, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT a.*, e.display_name AS author_name
    FROM announcements a LEFT JOIN employees e ON e.id = a.published_by
    ORDER BY a.pinned DESC, a.published_at DESC
  `).all();
  return ok(res, rows);
});

router.post('/announcements', authenticate, requireRole('super_admin', 'hr', 'it_admin'), (req, res) => {
  const db = getDb();
  const { title, content, category = 'General', priority = 'Normal', pinned = 0 } = req.body || {};
  if (!title || !content) return fail(res, 'title and content required', 400);
  const info = db.prepare('INSERT INTO announcements (title, content, category, priority, pinned, published_by) VALUES (?, ?, ?, ?, ?, ?)')
    .run(title, content, category, priority, pinned ? 1 : 0, req.user.employee_id);
  return ok(res, { id: info.lastInsertRowid }, 'Announcement published', 201);
});

router.get('/policies', authenticate, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT p.*,
           (SELECT COUNT(*) FROM policy_acknowledgements pa WHERE pa.policy_id = p.id) AS ack_count,
           (SELECT COUNT(*) FROM policy_acknowledgements pa WHERE pa.policy_id = p.id AND pa.employee_id = ?) AS my_ack
    FROM policies p ORDER BY p.id
  `).all(req.user.employee_id || 0);
  return ok(res, rows);
});

router.post('/policies/:id/acknowledge', authenticate, (req, res) => {
  const db = getDb();
  if (!req.user.employee_id) return fail(res, 'No employee record', 400);
  db.prepare('INSERT OR IGNORE INTO policy_acknowledgements (policy_id, employee_id) VALUES (?, ?)')
    .run(Number(req.params.id), req.user.employee_id);
  return ok(res, { acknowledged: true }, 'Policy acknowledged');
});

router.get('/notifications', authenticate, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY is_read ASC, id DESC LIMIT 30').all(req.user.id);
  return ok(res, rows);
});

router.patch('/notifications/read-all', authenticate, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  return ok(res, { read: true }, 'All notifications marked as read');
});

module.exports = router;
