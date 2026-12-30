const { fail } = require('../utils/response');

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return fail(res, 'Authentication required', 401);
    if (!allowedRoles.includes(req.user.role_name)) {
      return fail(res, `Access denied for role '${req.user.role_display_name}'`, 403);
    }
    next();
  };
}

function requirePermission(permCode) {
  return (req, res, next) => {
    if (!req.user) return fail(res, 'Authentication required', 401);
    if (req.user.role_name === 'super_admin') return next();
    if (!req.user.permissions?.includes(permCode)) {
      return fail(res, `Missing required permission: ${permCode}`, 403);
    }
    next();
  };
}

function canViewSalary(user, targetEmployeeId) {
  if (!user) return false;
  if (user.role_name === 'super_admin' || user.role_name === 'hr') return true;
  if (Number(user.employee_id) === Number(targetEmployeeId)) return true;
  return false;
}

function canViewStatutory(user, targetEmployeeId) {
  if (!user) return false;
  if (user.role_name === 'super_admin' || user.role_name === 'hr') return true;
  if (Number(user.employee_id) === Number(targetEmployeeId)) return true;
  return false;
}

module.exports = {
  requireRole,
  requirePermission,
  canViewSalary,
  canViewStatutory,
};
