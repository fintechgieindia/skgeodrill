const jwt = require('jsonwebtoken');
const pool = require('../config/db');

/**
 * Verifies JWT token and attaches live user + role + location info to req.user.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev_secret');
    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role_id, u.location_id, u.is_active,
              r.code AS role_code, r.name AS role_name, r.permissions,
              l.name AS location_name, l.type AS location_type, l.code AS location_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN locations l ON u.location_id = l.id
       WHERE u.id = ?`,
      [decoded.id]
    );

    if (!rows.length || !rows[0].is_active) {
      return res.status(401).json({ message: 'User account inactive or not found' });
    }

    const user = rows[0];
    if (typeof user.permissions === 'string') {
      try {
        user.permissions = JSON.parse(user.permissions);
      } catch {
        user.permissions = [];
      }
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

/**
 * Checks whether a user has global cross-location data visibility.
 */
function hasGlobalScope(user) {
  if (!user) return false;
  if (user.role_code === 'owner') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.includes('*') || perms.includes('scope:global')) return true;
  if (user.role_code === 'india_manager' && !perms.some((p) => p.startsWith('mod:'))) return true;
  return false;
}

/**
 * Checks whether the current user is scoped to a single assigned warehouse location.
 */
function isWarehouseScoped(user) {
  return !!user && !hasGlobalScope(user);
}

/**
 * Restricts route access to specific role codes.
 */
function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (req.user.role_code === 'owner' || perms.includes('*') || allowedRoles.includes(req.user.role_code)) {
      return next();
    }
    return res.status(403).json({ message: 'Forbidden: insufficient role permissions' });
  };
}

/**
 * Allows access when the user's role grants any of the required module permissions,
 * or falls back to allowedRoles for legacy roles not yet configured with mod:* checkboxes.
 */
function requirePermission(requiredPerms, ...fallbackRoles) {
  const permList = Array.isArray(requiredPerms) ? requiredPerms : [requiredPerms];
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (req.user.role_code === 'owner' || perms.includes('*')) {
      return next();
    }
    if (perms.some((p) => p.startsWith('mod:'))) {
      if (permList.some((p) => perms.includes(p))) {
        return next();
      }
      return res.status(403).json({ message: 'Forbidden: module permission not granted to your role' });
    }
    if (fallbackRoles.includes(req.user.role_code)) {
      return next();
    }
    return res.status(403).json({ message: 'Forbidden: insufficient role permissions' });
  };
}

module.exports = {
  authenticate,
  requireRoles,
  requirePermission,
  hasGlobalScope,
  isWarehouseScoped
};
