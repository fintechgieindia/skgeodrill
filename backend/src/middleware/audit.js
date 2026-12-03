const pool = require('../config/db');

async function recordAudit(user, action, entityType, entityId, details) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user?.id || null, user?.name || 'System', action, entityType, entityId || null, details || null]
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

module.exports = { recordAudit };
