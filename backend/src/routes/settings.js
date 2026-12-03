const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authenticate, requireRoles, requirePermission } = require('../middleware/auth');
const { recordAudit } = require('../middleware/audit');
const { buildPartialUpdate } = require('../utils/helpers');

const router = express.Router();

// Location Types (Dynamic)
router.get('/location-types', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT lt.*,
             (SELECT COUNT(*) FROM locations l WHERE l.type = lt.code) AS usage_count
      FROM location_types lt
      ORDER BY lt.is_system DESC, lt.name ASC
    `);
    res.json({ types: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load location types', error: err.message });
  }
});

router.post('/location-types', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const { name, code } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Type name is required' });
    }
    const cleanCode = (code || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!cleanCode) {
      return res.status(400).json({ message: 'Valid type code/name is required' });
    }
    const [result] = await pool.query(
      'INSERT INTO location_types (code, name, is_system) VALUES (?, ?, 0)',
      [cleanCode, name.trim()]
    );
    await recordAudit(req.user, 'LOCATION_TYPE_CREATED', 'location_type', result.insertId, `${cleanCode} - ${name.trim()}`);
    res.status(201).json({ id: result.insertId, code: cleanCode, name: name.trim(), message: 'Location type added' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'This location type already exists' });
    }
    res.status(500).json({ message: 'Failed to create location type', error: err.message });
  }
});

router.put('/location-types/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Type name is required' });
    }
    await pool.query('UPDATE location_types SET name = ? WHERE id = ?', [name.trim(), id]);
    await recordAudit(req.user, 'LOCATION_TYPE_UPDATED', 'location_type', id, `Renamed to ${name.trim()}`);
    res.json({ message: 'Location type updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update location type', error: err.message });
  }
});

router.delete('/location-types/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM location_types WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Location type not found' });

    const [inUse] = await pool.query('SELECT COUNT(*) AS cnt FROM locations WHERE type = ?', [rows[0].code]);
    if (Number(inUse[0]?.cnt || 0) > 0) {
      return res.status(400).json({ message: `Cannot delete "${rows[0].name}" because ${inUse[0].cnt} location(s) use this type.` });
    }

    await pool.query('DELETE FROM location_types WHERE id = ?', [id]);
    await recordAudit(req.user, 'LOCATION_TYPE_DELETED', 'location_type', id, `Deleted ${rows[0].code}`);
    res.json({ message: 'Location type deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete location type', error: err.message });
  }
});

// GST Rates (Dynamic)
router.get('/gst-rates', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT gr.*,
             (SELECT COUNT(*) FROM po_items poi WHERE poi.gst_percent = gr.rate) AS usage_count
      FROM gst_rates gr
      ORDER BY gr.rate ASC
    `);
    res.json({ gstRates: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load GST rates', error: err.message });
  }
});

router.post('/gst-rates', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const raw = req.body.rate !== undefined ? req.body.rate : req.body.name;
    const rateNum = parseFloat(String(raw || '').replace(/%/g, '').trim());
    if (Number.isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
      return res.status(400).json({ message: 'Enter a valid GST percentage between 0 and 100' });
    }
    const cleanRate = Number(rateNum.toFixed(2));
    const cleanCode = String(cleanRate);
    const cleanName = `${cleanCode}%`;

    const [result] = await pool.query(
      'INSERT INTO gst_rates (code, name, rate, is_system) VALUES (?, ?, ?, 0)',
      [cleanCode, cleanName, cleanRate]
    );
    await recordAudit(req.user, 'GST_RATE_CREATED', 'gst_rate', result.insertId, cleanName);
    res.status(201).json({ id: result.insertId, code: cleanCode, name: cleanName, rate: cleanRate, message: 'GST rate added' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'This GST rate already exists' });
    }
    res.status(500).json({ message: 'Failed to create GST rate', error: err.message });
  }
});

router.put('/gst-rates/:id', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const raw = req.body.rate !== undefined ? req.body.rate : req.body.name;
    const rateNum = parseFloat(String(raw || '').replace(/%/g, '').trim());
    if (Number.isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
      return res.status(400).json({ message: 'Enter a valid GST percentage between 0 and 100' });
    }
    const cleanRate = Number(rateNum.toFixed(2));
    const cleanCode = String(cleanRate);
    const cleanName = `${cleanCode}%`;

    await pool.query('UPDATE gst_rates SET code = ?, name = ?, rate = ? WHERE id = ?', [cleanCode, cleanName, cleanRate, id]);
    await recordAudit(req.user, 'GST_RATE_UPDATED', 'gst_rate', id, `Updated GST rate to ${cleanName}`);
    res.json({ code: cleanCode, name: cleanName, rate: cleanRate, message: 'GST rate updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'This GST rate already exists' });
    }
    res.status(500).json({ message: 'Failed to update GST rate', error: err.message });
  }
});

router.delete('/gst-rates/:id', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM gst_rates WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'GST rate not found' });

    const [inUse] = await pool.query('SELECT COUNT(*) AS cnt FROM po_items WHERE gst_percent = ?', [rows[0].rate]);
    if (Number(inUse[0]?.cnt || 0) > 0) {
      return res.status(400).json({ message: `Cannot delete "${rows[0].name}" because ${inUse[0].cnt} PO item(s) use this rate.` });
    }

    await pool.query('DELETE FROM gst_rates WHERE id = ?', [id]);
    await recordAudit(req.user, 'GST_RATE_DELETED', 'gst_rate', id, `Deleted ${rows[0].name}`);
    res.json({ message: 'GST rate deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete GST rate', error: err.message });
  }
});

// Locations (readable by all authenticated users for dropdowns, editable by owner)
router.get('/locations', authenticate, async (req, res) => {
  try {
    const activeOnly = req.query.active_only === 'true';
    const [rows] = await pool.query(`
      SELECT * FROM locations
      ${activeOnly ? 'WHERE is_active = 1' : ''}
      ORDER BY FIELD(type, 'india_hub', 'warehouse', 'mining_area'), id
    `);
    res.json({ locations: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load locations', error: err.message });
  }
});

router.post('/locations', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const { code, name, type, country, city, address, currency, manager_name, phone } = req.body;
    if (!code || !name || !type) {
      return res.status(400).json({ message: 'Code, name, and type are required' });
    }
    const [result] = await pool.query(
      `INSERT INTO locations (code, name, type, country, city, address, currency, manager_name, phone)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code.trim().toUpperCase(), name.trim(), type, country || 'India', city || null, address || null, currency || 'USD', manager_name || null, phone || null]
    );
    await recordAudit(req.user, 'LOCATION_CREATED', 'location', result.insertId, `${code} - ${name}`);
    res.status(201).json({ id: result.insertId, message: 'Location created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Location code "${req.body.code}" already exists. Use a unique code.` });
    }
    if (err.code === 'ER_DATA_TOO_LONG') {
      return res.status(400).json({ message: 'One of the fields exceeds maximum allowed length (Code max 30 chars).' });
    }
    res.status(500).json({ message: 'Failed to create location', error: err.message });
  }
});

router.put('/locations/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const { clauses, values } = buildPartialUpdate(req.body, {
      name: 'string',
      type: 'string',
      country: 'nullable',
      city: 'nullable',
      address: 'nullable',
      currency: 'string',
      manager_name: 'nullable',
      phone: 'nullable',
      is_active: 'bool'
    });
    if (!clauses.length) {
      return res.status(400).json({ message: 'No fields provided to update' });
    }
    values.push(Number(req.params.id));
    await pool.query(`UPDATE locations SET ${clauses.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'Location updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update location', error: err.message });
  }
});

router.delete('/locations/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM locations WHERE id = ?', [id]);
    await recordAudit(req.user, 'LOCATION_DELETED', 'location', id, `Deleted location ${id}`);
    res.json({ message: 'Location deleted' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      await pool.query('UPDATE locations SET is_active = 0 WHERE id = ?', [Number(req.params.id)]);
      await recordAudit(req.user, 'LOCATION_DEACTIVATED', 'location', Number(req.params.id), 'Deactivated location with existing history');
      return res.json({ message: 'Location has existing stock/transfer history, so it was disabled instead of deleted.', deactivated: true });
    }
    res.status(500).json({ message: 'Failed to delete location', error: err.message });
  }
});

// Roles & Users (Owner only)
router.get('/roles', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*,
             (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
      FROM roles r
      ORDER BY r.id
    `);
    res.json({
      roles: rows.map((r) => ({
        ...r,
        permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions
      }))
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load roles', error: err.message });
  }
});

router.post('/roles', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const { code, name, description, permissions } = req.body;
    if (!code || !name) {
      return res.status(400).json({ message: 'Role code and name are required' });
    }
    const perms = Array.isArray(permissions) && permissions.length ? permissions : ['dashboard:warehouse', 'inventory:view_own'];
    const [result] = await pool.query(
      'INSERT INTO roles (code, name, description, permissions) VALUES (?, ?, ?, ?)',
      [code.trim().toLowerCase().replace(/\s+/g, '_'), name.trim(), description || null, JSON.stringify(perms)]
    );
    await recordAudit(req.user, 'ROLE_CREATED', 'role', result.insertId, name);
    res.status(201).json({ id: result.insertId, message: 'Role created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Role code "${req.body.code}" already exists.` });
    }
    res.status(500).json({ message: 'Failed to create role', error: err.message });
  }
});

router.put('/roles/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, permissions } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Role name is required' });
    }
    const [rows] = await pool.query('SELECT code, permissions FROM roles WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Role not found' });

    const nextPerms = rows[0].code === 'owner'
      ? ['*']
      : (Array.isArray(permissions) ? permissions : (typeof rows[0].permissions === 'string' ? JSON.parse(rows[0].permissions) : rows[0].permissions));

    await pool.query(
      'UPDATE roles SET name = ?, description = ?, permissions = ? WHERE id = ?',
      [name.trim(), description || null, JSON.stringify(nextPerms), id]
    );
    await recordAudit(req.user, 'ROLE_UPDATED', 'role', id, `Updated role ${name.trim()}`);
    res.json({ message: 'Role updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update role', error: err.message });
  }
});

router.get('/users', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT u.id, u.name, u.email, u.role_id, u.location_id, u.phone, u.is_active, u.last_login_at, u.created_at,
             r.code AS role_code, r.name AS role_name,
             l.name AS location_name, l.code AS location_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN locations l ON u.location_id = l.id
      ORDER BY u.id
    `);
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load users', error: err.message });
  }
});

router.post('/users', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const { name, email, password, role_id, location_id, phone } = req.body;
    if (!name || !email || !password || !role_id) {
      return res.status(400).json({ message: 'Name, email, password, and role are required' });
    }
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role_id, location_id, phone)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name.trim(), email.trim().toLowerCase(), hash, Number(role_id), location_id ? Number(location_id) : null, phone || null]
    );
    await recordAudit(req.user, 'USER_CREATED', 'user', result.insertId, `${email} (role_id=${role_id})`);
    res.status(201).json({ id: result.insertId, message: 'User created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Email "${req.body.email}" is already registered.` });
    }
    res.status(500).json({ message: 'Failed to create user', error: err.message });
  }
});

router.put('/users/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const { password } = req.body;
    if (password && password.length >= 6) {
      const hash = await bcrypt.hash(password, 10);
      await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, Number(req.params.id)]);
    }
    const { clauses, values } = buildPartialUpdate(req.body, {
      name: 'string',
      role_id: 'number',
      location_id: 'number',
      phone: 'nullable',
      is_active: 'bool'
    });
    if (clauses.length) {
      values.push(Number(req.params.id));
      await pool.query(`UPDATE users SET ${clauses.join(', ')} WHERE id = ?`, values);
    }
    await recordAudit(req.user, 'USER_UPDATED', 'user', Number(req.params.id), `Updated user ${req.params.id}`);
    res.json({ message: 'User updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update user', error: err.message });
  }
});

router.delete('/users/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ message: 'You cannot delete your own logged-in Admin account.' });
    }
    await pool.query('DELETE FROM users WHERE id = ?', [id]);
    await recordAudit(req.user, 'USER_DELETED', 'user', id, `Deleted user ${id}`);
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete user', error: err.message });
  }
});

router.delete('/roles/:id', authenticate, requireRoles('owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT code FROM roles WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Role not found' });
    if (['owner', 'india_manager', 'warehouse_manager'].includes(rows[0].code)) {
      return res.status(400).json({ message: 'Built-in system roles cannot be deleted.' });
    }
    await pool.query('DELETE FROM roles WHERE id = ?', [id]);
    res.json({ message: 'Role deleted' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(400).json({ message: 'Role is assigned to existing users. Reassign them first.' });
    }
    res.status(500).json({ message: 'Failed to delete role', error: err.message });
  }
});

// System Settings (Product rules, Transfer rules)
router.get('/system', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM system_settings ORDER BY setting_key');
    res.json({ settings: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load settings', error: err.message });
  }
});

router.put('/system', authenticate, requirePermission('mod:settings_rules', 'owner'), async (req, res) => {
  try {
    const { settings } = req.body; // [{ setting_key, setting_value }]
    if (!Array.isArray(settings)) {
      return res.status(400).json({ message: 'settings array required' });
    }
    for (const s of settings) {
      await pool.query(
        'UPDATE system_settings SET setting_value = ? WHERE setting_key = ?',
        [String(s.setting_value), s.setting_key]
      );
    }
    await recordAudit(req.user, 'SETTINGS_UPDATED', 'system_settings', null, `Updated ${settings.length} settings`);
    res.json({ message: 'System settings saved' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update settings', error: err.message });
  }
});

router.get('/audit-logs', authenticate, requirePermission('mod:settings_audit_logs', 'owner'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150');
    res.json({ logs: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load audit logs', error: err.message });
  }
});

module.exports = router;
