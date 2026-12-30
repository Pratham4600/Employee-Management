const jwt = require('jsonwebtoken');
const { getDb } = require('../../db/database');
const { fail } = require('../utils/response');

const JWT_SECRET = () => process.env.JWT_SECRET || 'technova-it-ems-super-secret-jwt-key-change-in-prod';
const JWT_REFRESH_SECRET = () => process.env.JWT_REFRESH_SECRET || 'technova-it-ems-refresh-secret-key-change-in-prod';

function signAccessToken(payload) {
  return jwt.sign(payload, JWT_SECRET(), { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
}

function signRefreshToken(payload) {
  return jwt.sign(payload, JWT_REFRESH_SECRET(), { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' });
}

function setAuthCookies(res, accessToken, refreshToken, remember = true) {
  const baseOpts = {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
  res.cookie('ems_token', accessToken, {
    ...baseOpts,
    maxAge: remember ? 8 * 60 * 60 * 1000 : undefined,
  });
  res.cookie('ems_refresh', refreshToken, {
    ...baseOpts,
    maxAge: remember ? 7 * 24 * 60 * 60 * 1000 : undefined,
  });
}

function clearAuthCookies(res) {
  res.clearCookie('ems_token', { path: '/' });
  res.clearCookie('ems_refresh', { path: '/' });
}

function loadUserContext(userId) {
  const db = getDb();
  const user = db.prepare(`
    SELECT u.id, u.email, u.role_id, u.employee_id, u.is_active, u.must_change_password,
           r.name AS role_name, r.display_name AS role_display_name,
           e.emp_code, e.display_name, e.department_id, e.avatar_color
    FROM users u
    JOIN roles r ON r.id = u.role_id
    LEFT JOIN employees e ON e.id = u.employee_id
    WHERE u.id = ? AND u.deleted_at IS NULL
  `).get(userId);
  if (!user) return null;
  const perms = db.prepare(`
    SELECT p.code FROM role_permissions rp
    JOIN permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `).all(user.role_id).map((r) => r.code);
  user.permissions = perms;
  return user;
}

function authenticate(req, res, next) {
  let token = req.cookies?.ems_token;
  const authHeader = req.headers.authorization;
  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7);
  }
  if (!token) {
    return fail(res, 'Authentication required', 401);
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET());
    const user = loadUserContext(decoded.sub);
    if (!user || !user.is_active) {
      return fail(res, 'Account inactive or not found', 401);
    }
    req.user = user;
    next();
  } catch {
    return fail(res, 'Invalid or expired session token', 401);
  }
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  setAuthCookies,
  clearAuthCookies,
  loadUserContext,
  authenticate,
  JWT_REFRESH_SECRET,
};
