const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Joi = require('joi');
const { getDb } = require('../../db/database');
const { ok, fail } = require('../utils/response');
const { getPublicBaseUrl } = require('../utils/url');
const {
  signAccessToken,
  signRefreshToken,
  setAuthCookies,
  clearAuthCookies,
  loadUserContext,
  authenticate,
  JWT_REFRESH_SECRET,
} = require('../middlewares/auth');
const { logAudit } = require('../services/auditService');
const { sendMail } = require('../utils/mailer');

const router = express.Router();

const DEMO_ROLE_EMAILS = {
  super_admin: 'admin@technova.com',
  hr: 'hr@technova.com',
  it_admin: 'it@technova.com',
  manager: 'manager@technova.com',
  employee: 'employee@technova.com',
};

function buildAuthResponse(user, accessToken) {
  return {
    token: accessToken,
    user: {
      id: user.id,
      email: user.email,
      role: user.role_name,
      role_display_name: user.role_display_name,
      employee_id: user.employee_id,
      emp_code: user.emp_code,
      display_name: user.display_name,
      department_id: user.department_id,
      avatar_color: user.avatar_color,
      permissions: user.permissions,
    },
  };
}

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Login with email and password
 *     tags: [Auth]
 */
router.post('/login', (req, res) => {
  const schema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required(),
    remember: Joi.boolean().default(true),
  });
  const { error, value } = schema.validate(req.body);
  if (error) return fail(res, error.details[0].message, 400);

  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL').get(value.email);
  if (!row) return fail(res, 'Invalid email or password', 401);

  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    return fail(res, 'Account temporarily locked after 5 failed attempts. Try again in 15 minutes.', 423);
  }

  const valid = bcrypt.compareSync(value.password, row.password_hash);
  if (!valid) {
    const attempts = (row.failed_attempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(attempts, lockedUntil, row.id);
    return fail(res, lockedUntil ? 'Account locked for 15 minutes due to 5 failed attempts.' : 'Invalid email or password', 401);
  }

  if (!row.is_active) return fail(res, 'Account is deactivated. Contact HR.', 403);

  const user = loadUserContext(row.id);
  const accessToken = signAccessToken({ sub: user.id, role: user.role_name });
  const refreshToken = signRefreshToken({ sub: user.id });

  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP, refresh_token = ? WHERE id = ?').run(refreshToken, user.id);
  setAuthCookies(res, accessToken, refreshToken, value.remember);
  logAudit({ user, action: 'LOGIN', entityType: 'user', entityId: user.id, ip: req.ip });

  return ok(res, buildAuthResponse(user, accessToken), 'Logged in successfully');
});

/**
 * @swagger
 * /api/auth/demo-login:
 *   post:
 *     summary: One-click demo role login
 *     tags: [Auth]
 */
router.post('/demo-login', (req, res) => {
  const { role } = req.body || {};
  const email = DEMO_ROLE_EMAILS[role];
  if (!email) return fail(res, 'Invalid demo role', 400);

  const db = getDb();
  const row = db.prepare('SELECT id, is_active FROM users WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL').get(email);
  if (!row || !row.is_active) return fail(res, 'Demo account not available', 404);

  const user = loadUserContext(row.id);
  const accessToken = signAccessToken({ sub: user.id, role: user.role_name });
  const refreshToken = signRefreshToken({ sub: user.id });
  db.prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP, refresh_token = ? WHERE id = ?').run(refreshToken, user.id);
  setAuthCookies(res, accessToken, refreshToken, true);
  logAudit({ user, action: 'DEMO_LOGIN', entityType: 'user', entityId: user.id, newValues: { role }, ip: req.ip });

  return ok(res, buildAuthResponse(user, accessToken), `Signed in as ${user.role_display_name}`);
});

router.post('/refresh', (req, res) => {
  const token = req.cookies?.ems_refresh || req.body?.refresh_token;
  if (!token) return fail(res, 'Refresh token required', 401);
  try {
    const decoded = jwt.verify(token, JWT_REFRESH_SECRET());
    const user = loadUserContext(decoded.sub);
    if (!user || !user.is_active) return fail(res, 'Invalid refresh session', 401);
    const accessToken = signAccessToken({ sub: user.id, role: user.role_name });
    setAuthCookies(res, accessToken, token, true);
    return ok(res, buildAuthResponse(user, accessToken), 'Token refreshed');
  } catch {
    return fail(res, 'Invalid refresh token', 401);
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookies(res);
  return ok(res, null, 'Logged out');
});

router.get('/me', authenticate, (req, res) => {
  return ok(res, { user: buildAuthResponse(req.user, null).user }, 'Current user');
});

router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  if (!email) return fail(res, 'Email is required', 400);
  const db = getDb();
  const user = db.prepare('SELECT id, email FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  if (user) {
    const token = crypto.randomBytes(24).toString('hex');
    const exp = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?').run(token, exp, user.id);
    const resetLink = `${getPublicBaseUrl(req)}/#/reset-password?token=${token}`;
    await sendMail({
      to: user.email,
      subject: 'IT-EMS Password Reset',
      text: `Reset your password using this link: ${resetLink}`,
    });
    return ok(res, { dev_reset_link: resetLink, token }, 'Password reset link generated (logged to dev console)');
  }
  return ok(res, null, 'If the email exists, a reset link has been sent');
});

router.post('/reset-password', (req, res) => {
  const { token, new_password } = req.body || {};
  if (!token || !new_password || new_password.length < 6) {
    return fail(res, 'Valid token and password (min 6 chars) required', 400);
  }
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE reset_token = ?').get(token);
  if (!user || !user.reset_token_expires || new Date(user.reset_token_expires) < new Date()) {
    return fail(res, 'Reset token is invalid or expired', 400);
  }
  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL, failed_attempts = 0, locked_until = NULL WHERE id = ?').run(hash, user.id);
  return ok(res, null, 'Password has been reset successfully');
});

router.post('/change-password', authenticate, (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password || new_password.length < 6) {
    return fail(res, 'Current and new password (min 6 chars) required', 400);
  }
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(current_password, row.password_hash)) {
    return fail(res, 'Current password is incorrect', 400);
  }
  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hash, req.user.id);
  logAudit({ user: req.user, action: 'CHANGE_PASSWORD', entityType: 'user', entityId: req.user.id, ip: req.ip });
  return ok(res, null, 'Password updated successfully');
});

module.exports = router;
