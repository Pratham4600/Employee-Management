const { getDb } = require('../../db/database');

function logAudit({ user, action, entityType, entityId = null, oldValues = null, newValues = null, ip = '127.0.0.1' }) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO audit_logs (user_id, user_email, action, entity_type, entity_id, old_values, new_values, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user?.id || null,
      user?.email || 'system',
      action,
      entityType,
      entityId !== null && entityId !== undefined ? String(entityId) : null,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
      ip || '127.0.0.1'
    );
  } catch {
    // audit logging must never crash primary request
  }
}

module.exports = { logAudit };
