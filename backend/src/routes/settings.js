const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authenticate, requireRoles, requirePermission } = require('../middleware/auth');
const { recordAudit } = require('../middleware/audit');
const { buildPartialUpdate } = require('../utils/helpers');
const { createTransporter, renderTemplate, buildNotificationHtml } = require('../utils/mailer');
const { CUSTOM_FIELD_MODULES, CUSTOM_FIELD_TYPES, prepareCustomFields, attachCustomFields } = require('../utils/customFields');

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

router.post('/location-types', authenticate, requirePermission('mod:settings_locations', 'owner'), async (req, res) => {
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

router.put('/location-types/:id', authenticate, requirePermission('mod:settings_locations', 'owner'), async (req, res) => {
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

router.delete('/location-types/:id', authenticate, requirePermission('mod:settings_locations', 'owner'), async (req, res) => {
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
    res.json({ locations: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load locations', error: err.message });
  }
});

router.post('/locations', authenticate, requirePermission('mod:settings_locations', 'owner'), async (req, res) => {
  try {
    const { code, name, type, country, city, address, currency, manager_name, phone, custom_fields } = req.body;
    if (!code || !name || !type) {
      return res.status(400).json({ message: 'Code, name, and type are required' });
    }
    const cfJson = await prepareCustomFields('locations', custom_fields);
    const [result] = await pool.query(
      `INSERT INTO locations (code, name, type, country, city, address, currency, manager_name, phone, custom_fields)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code.trim().toUpperCase(), name.trim(), type, country || 'India', city || null, address || null, currency || 'USD', manager_name || null, phone || null, cfJson]
    );
    await recordAudit(req.user, 'LOCATION_CREATED', 'location', result.insertId, `${code} - ${name}`);
    res.status(201).json({ id: result.insertId, message: 'Location created' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Location code "${req.body.code}" already exists. Use a unique code.` });
    }
    if (err.code === 'ER_DATA_TOO_LONG') {
      return res.status(400).json({ message: 'One of the fields exceeds maximum allowed length (Code max 30 chars).' });
    }
    res.status(500).json({ message: 'Failed to create location', error: err.message });
  }
});

router.put('/locations/:id', authenticate, requirePermission('mod:settings_locations', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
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
    if (req.body.custom_fields !== undefined) {
      const [existing] = await pool.query('SELECT custom_fields FROM locations WHERE id = ?', [id]);
      const cfJson = await prepareCustomFields('locations', req.body.custom_fields, existing[0]?.custom_fields);
      clauses.push('`custom_fields` = ?');
      values.push(cfJson);
    }
    if (!clauses.length) {
      return res.status(400).json({ message: 'No fields provided to update' });
    }
    values.push(id);
    await pool.query(`UPDATE locations SET ${clauses.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'Location updated' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update location', error: err.message });
  }
});

router.delete('/locations/:id', authenticate, requirePermission('mod:settings_locations', 'owner'), async (req, res) => {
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

// Roles & Users (Admin or role granted mod:settings_users)
router.get('/roles', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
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

router.post('/roles', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
  try {
    const { code, name, description, permissions } = req.body;
    if (!code || !name) {
      return res.status(400).json({ message: 'Role code and name are required' });
    }
    const cleanCode = code.trim().toLowerCase().replace(/\s+/g, '_');
    if (cleanCode === 'owner' && req.user.role_code !== 'owner') {
      return res.status(403).json({ message: 'Only Admin can manage the Admin role.' });
    }
    let perms = Array.isArray(permissions) && permissions.length ? permissions : ['dashboard:warehouse', 'inventory:view_own'];
    if (req.user.role_code !== 'owner') {
      perms = perms.filter((p) => p !== '*');
    }
    const [result] = await pool.query(
      'INSERT INTO roles (code, name, description, permissions) VALUES (?, ?, ?, ?)',
      [cleanCode, name.trim(), description || null, JSON.stringify(perms)]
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

router.put('/roles/:id', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, permissions } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Role name is required' });
    }
    const [rows] = await pool.query('SELECT code, permissions FROM roles WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Role not found' });
    if (rows[0].code === 'owner' && req.user.role_code !== 'owner') {
      return res.status(403).json({ message: 'Only Admin can modify the Admin role.' });
    }

    const nextPerms = rows[0].code === 'owner'
      ? ['*']
      : (Array.isArray(permissions)
          ? (req.user.role_code === 'owner' ? permissions : permissions.filter((p) => p !== '*'))
          : (typeof rows[0].permissions === 'string' ? JSON.parse(rows[0].permissions) : rows[0].permissions));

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

router.get('/users', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT u.id, u.name, u.email, u.role_id, u.location_id, u.phone, u.is_active, u.last_login_at, u.created_at, u.custom_fields,
             r.code AS role_code, r.name AS role_name,
             l.name AS location_name, l.code AS location_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN locations l ON u.location_id = l.id
      ORDER BY u.id
    `);
    res.json({ users: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load users', error: err.message });
  }
});

router.post('/users', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
  try {
    const { name, email, password, role_id, location_id, phone, custom_fields } = req.body;
    if (!name || !email || !password || !role_id) {
      return res.status(400).json({ message: 'Name, email, password, and role are required' });
    }
    if (req.user.role_code !== 'owner') {
      const [rRows] = await pool.query('SELECT code FROM roles WHERE id = ?', [Number(role_id)]);
      if (rRows[0]?.code === 'owner') {
        return res.status(403).json({ message: 'Only Admin can create an Admin user.' });
      }
    }
    const cfJson = await prepareCustomFields('users', custom_fields);
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role_id, location_id, phone, custom_fields)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name.trim(), email.trim().toLowerCase(), hash, Number(role_id), location_id ? Number(location_id) : null, phone || null, cfJson]
    );
    await recordAudit(req.user, 'USER_CREATED', 'user', result.insertId, `${email} (role_id=${role_id})`);
    res.status(201).json({ id: result.insertId, message: 'User created' });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Email "${req.body.email}" is already registered.` });
    }
    res.status(500).json({ message: 'Failed to create user', error: err.message });
  }
});

router.put('/users/:id', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
  try {
    const targetUserId = Number(req.params.id);
    const [existingUsers] = await pool.query('SELECT u.custom_fields, r.code AS role_code FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?', [targetUserId]);
    if (!existingUsers.length) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (req.user.role_code !== 'owner') {
      if (existingUsers[0]?.role_code === 'owner') {
        return res.status(403).json({ message: 'Only Admin can modify an Admin account.' });
      }
      if (req.body.role_id) {
        const [rRows] = await pool.query('SELECT code FROM roles WHERE id = ?', [Number(req.body.role_id)]);
        if (rRows[0]?.code === 'owner') {
          return res.status(403).json({ message: 'Only Admin can assign the Admin role.' });
        }
      }
    }
    const { password, email } = req.body;
    if (password && password.length >= 6) {
      const hash = await bcrypt.hash(password, 10);
      await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, targetUserId]);
    }
    const body = { ...req.body };
    if (email !== undefined && String(email).trim()) {
      body.email = String(email).trim().toLowerCase();
    } else {
      delete body.email;
    }
    const { clauses, values } = buildPartialUpdate(body, {
      name: 'string',
      email: 'string',
      role_id: 'number',
      location_id: 'number',
      phone: 'nullable',
      is_active: 'bool'
    });
    if (body.custom_fields !== undefined) {
      const cfJson = await prepareCustomFields('users', body.custom_fields, existingUsers[0].custom_fields);
      clauses.push('custom_fields = ?');
      values.push(cfJson);
    }
    if (clauses.length) {
      values.push(targetUserId);
      await pool.query(`UPDATE users SET ${clauses.join(', ')} WHERE id = ?`, values);
    }
    await recordAudit(req.user, 'USER_UPDATED', 'user', targetUserId, `Updated user ${targetUserId}`);
    res.json({ message: 'User updated' });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Email "${req.body.email}" is already registered.` });
    }
    res.status(500).json({ message: 'Failed to update user', error: err.message });
  }
});

router.delete('/users/:id', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ message: 'You cannot delete your own logged-in Admin account.' });
    }
    if (req.user.role_code !== 'owner') {
      const [uRows] = await pool.query('SELECT r.code AS role_code FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?', [id]);
      if (uRows[0]?.role_code === 'owner') {
        return res.status(403).json({ message: 'Only Admin can delete an Admin account.' });
      }
    }
    await pool.query('DELETE FROM users WHERE id = ?', [id]);
    await recordAudit(req.user, 'USER_DELETED', 'user', id, `Deleted user ${id}`);
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete user', error: err.message });
  }
});

router.delete('/roles/:id', authenticate, requirePermission('mod:settings_users', 'owner'), async (req, res) => {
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

const DEFAULT_COMPANY = {
  id: 1,
  company_name: 'SK Geo Drill',
  short_name: 'SK',
  tagline: 'Vehicle & Export ERP',
  logo_data: null,
  favicon_data: null,
  email: '',
  phone: '',
  website: '',
  gst_number: '',
  address: '',
  city: '',
  state: '',
  country: 'India',
  postal_code: '',
  sidebar_color: '#0F172A',
  sidebar_accent_color: '#2563EB',
  header_color: '#FFFFFF'
};

function normalizeHexColor(val, fallback) {
  if (!val) return fallback;
  let s = String(val).trim();
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9A-Fa-f]{3}$/.test(s)) {
    s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(s)) return null;
  return s.toUpperCase();
}

// Company Settings (Public read for Login + Sidebar branding, Admin edit)
router.get('/company', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM company_settings WHERE id = 1 LIMIT 1');
    res.json({ company: rows[0] || DEFAULT_COMPANY });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load company settings', error: err.message });
  }
});

router.put('/company', authenticate, requirePermission('mod:settings_company', 'owner'), async (req, res) => {
  try {
    const {
      company_name,
      short_name,
      tagline,
      logo_data,
      favicon_data,
      email,
      phone,
      website,
      gst_number,
      address,
      city,
      state,
      country,
      postal_code
    } = req.body || {};

    if (!company_name || !String(company_name).trim()) {
      return res.status(400).json({ message: 'Company Name is required' });
    }

    const cleanName = String(company_name).trim();
    const autoShort = cleanName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');
    const cleanShort = (short_name ? String(short_name).trim() : autoShort || 'CO').slice(0, 10).toUpperCase();

    await pool.query(
      `INSERT INTO company_settings (id, company_name, short_name, tagline, logo_data, favicon_data, email, phone, website, gst_number, address, city, state, country, postal_code)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         company_name = VALUES(company_name),
         short_name = VALUES(short_name),
         tagline = VALUES(tagline),
         logo_data = VALUES(logo_data),
         favicon_data = VALUES(favicon_data),
         email = VALUES(email),
         phone = VALUES(phone),
         website = VALUES(website),
         gst_number = VALUES(gst_number),
         address = VALUES(address),
         city = VALUES(city),
         state = VALUES(state),
         country = VALUES(country),
         postal_code = VALUES(postal_code)`,
      [
        cleanName,
        cleanShort,
        tagline ? String(tagline).trim() : null,
        logo_data || null,
        favicon_data || null,
        email ? String(email).trim() : null,
        phone ? String(phone).trim() : null,
        website ? String(website).trim() : null,
        gst_number ? String(gst_number).trim().toUpperCase() : null,
        address ? String(address).trim() : null,
        city ? String(city).trim() : null,
        state ? String(state).trim() : null,
        country ? String(country).trim() : 'India',
        postal_code ? String(postal_code).trim() : null
      ]
    );

    const [rows] = await pool.query('SELECT * FROM company_settings WHERE id = 1 LIMIT 1');
    await recordAudit(req.user, 'COMPANY_SETTINGS_UPDATED', 'company_settings', 1, `Updated company settings (${cleanName})`);
    res.json({ company: rows[0], message: 'Company settings saved' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save company settings', error: err.message });
  }
});

// Theme Settings (Sidebar color, Header color & active accent hex codes + dynamic presets)
router.get('/themes', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM theme_presets ORDER BY is_system DESC, id ASC');
    res.json({ presets: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load theme presets', error: err.message });
  }
});

router.post('/themes', authenticate, requirePermission('mod:settings_theme', 'owner'), async (req, res) => {
  try {
    const { name, sidebar_color, sidebar_accent_color, header_color } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Theme preset name is required' });
    }
    const cleanSidebar = normalizeHexColor(sidebar_color, '#0F172A');
    const cleanAccent = normalizeHexColor(sidebar_accent_color, '#2563EB');
    const cleanHeader = normalizeHexColor(header_color, '#FFFFFF');
    if (!cleanSidebar || !cleanAccent || !cleanHeader) {
      return res.status(400).json({ message: 'Enter valid hex color codes.' });
    }
    const [result] = await pool.query(
      'INSERT INTO theme_presets (name, sidebar_color, sidebar_accent_color, header_color, is_system) VALUES (?, ?, ?, ?, 0)',
      [String(name).trim(), cleanSidebar, cleanAccent, cleanHeader]
    );
    await recordAudit(req.user, 'THEME_PRESET_CREATED', 'theme_preset', result.insertId, `${String(name).trim()} (${cleanSidebar})`);
    res.status(201).json({
      preset: {
        id: result.insertId,
        name: String(name).trim(),
        sidebar_color: cleanSidebar,
        sidebar_accent_color: cleanAccent,
        header_color: cleanHeader,
        is_system: 0
      },
      message: 'Theme preset saved'
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'A theme preset with this name already exists.' });
    }
    res.status(500).json({ message: 'Failed to create theme preset', error: err.message });
  }
});

router.delete('/themes/:id', authenticate, requirePermission('mod:settings_theme', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM theme_presets WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Theme preset not found' });
    if (rows[0].is_system) {
      return res.status(400).json({ message: 'Built-in presets cannot be deleted.' });
    }
    await pool.query('DELETE FROM theme_presets WHERE id = ?', [id]);
    await recordAudit(req.user, 'THEME_PRESET_DELETED', 'theme_preset', id, `Deleted ${rows[0].name}`);
    res.json({ message: 'Theme preset deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete theme preset', error: err.message });
  }
});

router.put('/theme', authenticate, requirePermission('mod:settings_theme', 'owner'), async (req, res) => {
  try {
    const { sidebar_color, sidebar_accent_color, header_color } = req.body || {};
    const cleanSidebar = normalizeHexColor(sidebar_color, '#0F172A');
    const cleanAccent = normalizeHexColor(sidebar_accent_color, '#2563EB');
    const cleanHeader = normalizeHexColor(header_color, '#FFFFFF');

    if (!cleanSidebar || !cleanAccent || !cleanHeader) {
      return res.status(400).json({ message: 'Please enter valid hex color codes (example: #0F172A, #1E3A8A, #14532D).' });
    }

    await pool.query(
      `INSERT INTO company_settings (id, company_name, short_name, tagline, country, sidebar_color, sidebar_accent_color, header_color)
       VALUES (1, 'SK Geo Drill', 'SK', 'Vehicle & Export ERP', 'India', ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         sidebar_color = VALUES(sidebar_color),
         sidebar_accent_color = VALUES(sidebar_accent_color),
         header_color = VALUES(header_color)`,
      [cleanSidebar, cleanAccent, cleanHeader]
    );

    const [rows] = await pool.query('SELECT * FROM company_settings WHERE id = 1 LIMIT 1');
    await recordAudit(req.user, 'THEME_SETTINGS_UPDATED', 'company_settings', 1, `Sidebar ${cleanSidebar}, Accent ${cleanAccent}, Header ${cleanHeader}`);
    res.json({ company: rows[0], message: 'Theme settings saved' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save theme settings', error: err.message });
  }
});

// SMTP / Email Settings (Admin / permitted users only; password masked on read)
function maskSmtpRow(row) {
  if (!row) {
    return {
      id: 1,
      is_enabled: false,
      host: '',
      port: 587,
      encryption: 'tls',
      username: '',
      has_password: false,
      password: '',
      from_name: '',
      from_email: '',
      reply_to: ''
    };
  }
  return {
    id: row.id,
    is_enabled: Boolean(row.is_enabled),
    host: row.host || '',
    port: Number(row.port || 587),
    encryption: row.encryption || 'tls',
    username: row.username || '',
    has_password: Boolean(row.password),
    password: '',
    from_name: row.from_name || '',
    from_email: row.from_email || '',
    reply_to: row.reply_to || '',
    updated_at: row.updated_at
  };
}

router.get('/smtp', authenticate, requirePermission('mod:settings_smtp', 'owner'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM smtp_settings WHERE id = 1 LIMIT 1');
    res.json({ smtp: maskSmtpRow(rows[0]) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load SMTP settings', error: err.message });
  }
});

router.put('/smtp', authenticate, requirePermission('mod:settings_smtp', 'owner'), async (req, res) => {
  try {
    const {
      is_enabled,
      host,
      port,
      encryption,
      username,
      password,
      clear_password,
      from_name,
      from_email,
      reply_to
    } = req.body || {};

    const enabledFlag = is_enabled ? 1 : 0;
    const cleanHost = host ? String(host).trim() : null;
    const cleanPort = Number(port || 587);
    const cleanEnc = ['none', 'tls', 'ssl'].includes(String(encryption || '').toLowerCase())
      ? String(encryption).toLowerCase()
      : 'tls';

    if (enabledFlag && (!cleanHost || !cleanPort || !(from_email || username))) {
      return res.status(400).json({ message: 'SMTP Host, Port, and From Email / Username are required when SMTP is enabled.' });
    }

    const [existingRows] = await pool.query('SELECT password FROM smtp_settings WHERE id = 1 LIMIT 1');
    let nextPassword = existingRows[0]?.password || null;
    if (clear_password) {
      nextPassword = null;
    } else if (password && String(password).length > 0) {
      nextPassword = String(password);
    }

    await pool.query(
      `INSERT INTO smtp_settings (id, is_enabled, host, port, encryption, username, password, from_name, from_email, reply_to)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         is_enabled = VALUES(is_enabled),
         host = VALUES(host),
         port = VALUES(port),
         encryption = VALUES(encryption),
         username = VALUES(username),
         password = VALUES(password),
         from_name = VALUES(from_name),
         from_email = VALUES(from_email),
         reply_to = VALUES(reply_to)`,
      [
        enabledFlag,
        cleanHost,
        Number.isNaN(cleanPort) || cleanPort <= 0 ? 587 : cleanPort,
        cleanEnc,
        username ? String(username).trim() : null,
        nextPassword,
        from_name ? String(from_name).trim() : null,
        from_email ? String(from_email).trim() : null,
        reply_to ? String(reply_to).trim() : null
      ]
    );

    const [rows] = await pool.query('SELECT * FROM smtp_settings WHERE id = 1 LIMIT 1');
    await recordAudit(req.user, 'SMTP_SETTINGS_UPDATED', 'smtp_settings', 1, `Updated SMTP settings (${cleanHost || 'unconfigured'}, enabled=${Boolean(enabledFlag)})`);
    res.json({ smtp: maskSmtpRow(rows[0]), message: 'SMTP settings saved' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save SMTP settings', error: err.message });
  }
});

router.post('/smtp/test', authenticate, requirePermission('mod:settings_smtp', 'owner'), async (req, res) => {
  try {
    const {
      host,
      port,
      encryption,
      username,
      password,
      from_name,
      from_email,
      reply_to,
      test_to
    } = req.body || {};

    const [existingRows] = await pool.query('SELECT * FROM smtp_settings WHERE id = 1 LIMIT 1');
    const saved = existingRows[0] || {};
    const cfg = {
      host: host !== undefined ? host : saved.host,
      port: port !== undefined ? port : saved.port,
      encryption: encryption !== undefined ? encryption : saved.encryption,
      username: username !== undefined ? username : saved.username,
      password: password && String(password).length > 0 ? password : saved.password,
      from_name: from_name !== undefined ? from_name : saved.from_name,
      from_email: from_email !== undefined ? from_email : saved.from_email,
      reply_to: reply_to !== undefined ? reply_to : saved.reply_to
    };

    if (!cfg.host) {
      return res.status(400).json({ message: 'Enter SMTP Host first before testing.' });
    }

    const transporter = createTransporter(cfg);
    await transporter.verify();

    if (test_to && String(test_to).trim()) {
      const [coRows] = await pool.query('SELECT company_name FROM company_settings WHERE id = 1 LIMIT 1');
      const brand = coRows[0]?.company_name || 'SK Geo Drill';
      const senderEmail = cfg.from_email || cfg.username;
      if (!senderEmail) {
        return res.status(400).json({ message: 'From Email or SMTP Username is required to send a test email.' });
      }
      await transporter.sendMail({
        from: `"${cfg.from_name || brand}" <${senderEmail}>`,
        to: String(test_to).trim(),
        replyTo: cfg.reply_to || undefined,
        subject: `${brand} ERP — SMTP Test Email`,
        text: `Success! Your SMTP configuration on ${brand} Inventory ERP is working properly.\n\nHost: ${cfg.host}:${cfg.port} (${String(cfg.encryption || 'tls').toUpperCase()})`
      });
      return res.json({ message: `SMTP connected and test email sent to ${String(test_to).trim()}!` });
    }

    res.json({ message: 'SMTP server connection verified successfully!' });
  } catch (err) {
    res.status(400).json({ message: `SMTP test failed: ${err.message}` });
  }
});

// Notification Templates (Email content formatting & recipient config)
const SAMPLE_TEMPLATE_VARS = {
  transfer_number: 'TRF-2026-0008',
  transfer_type: 'india_to_mining',
  from_location: 'India Main Hub',
  to_location: 'Coast mine',
  transport_mode: 'SEA',
  dispatch_date: '2026-12-04',
  expected_eta: '2026-12-18',
  tracking_number: 'AWB-998811',
  target_vehicle: 'Core 200 Hydraulic Core Drilling Rig (C200-001)',
  chassis_numbers: 'C200-097',
  items_summary: 'HQ Wireline Drill Rod (3m) (5 pcs)',
  status: 'in_transit',
  received_date: '2026-12-04 05:10 PM',
  received_by: 'Coast Mine Manager',
  created_by: 'Admin',
  request_number: 'REQ-2026-0003',
  requesting_location: 'Ghana Warehouse 1',
  priority: 'HIGH',
  needed_by: '2026-12-15',
  requested_by: 'Ghana WH Manager',
  reviewed_by: 'Admin',
  po_number: 'PO-2026-0004',
  supplier_name: 'Atlas Drilling Supplies',
  destination_name: 'India Main Hub',
  order_date: '2026-12-04',
  expected_date: '2026-12-20',
  total_amount: '4,50,000.00',
  currency: 'INR',
  location_name: 'Ghana Warehouse 1',
  product_name: 'HQ Wireline Drill Rod (3m)',
  qty_change: '+10 pcs',
  remarks: 'Opening stock count',
  updated_by: 'Ghana WH Manager',
  expense_number: 'EXP-2026-0005',
  category_name: 'Sea Freight',
  amount: '25,000.00',
  amount_inr: '25,000.00',
  vendor_or_payee: 'Global Cargo Logistics',
  expense_date: '2026-12-04',
  recorded_by: 'India Hub Manager'
};

router.get('/notifications', authenticate, requirePermission('mod:settings_notifications', 'owner'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM notification_templates ORDER BY is_system DESC, id ASC');
    res.json({ templates: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load notification templates', error: err.message });
  }
});

router.post('/notifications', authenticate, requirePermission('mod:settings_notifications', 'owner'), async (req, res) => {
  try {
    const { template_key, name, description, is_enabled, notify_admin, recipient_emails, subject, body, available_vars } = req.body || {};
    if (!name || !subject || !body) {
      return res.status(400).json({ message: 'Template name, subject, and message body are required' });
    }
    const cleanKey = (template_key || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!cleanKey) {
      return res.status(400).json({ message: 'Valid template key / name is required' });
    }
    const [result] = await pool.query(
      `INSERT INTO notification_templates (template_key, name, description, is_enabled, is_system, notify_admin, recipient_emails, subject, body, available_vars)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      [
        cleanKey,
        String(name).trim(),
        description ? String(description).trim() : null,
        is_enabled === false ? 0 : 1,
        notify_admin === false ? 0 : 1,
        recipient_emails ? String(recipient_emails).trim() : null,
        String(subject).trim(),
        String(body),
        available_vars ? String(available_vars).trim() : 'company_name'
      ]
    );
    const [rows] = await pool.query('SELECT * FROM notification_templates WHERE id = ?', [result.insertId]);
    await recordAudit(req.user, 'NOTIFICATION_TEMPLATE_CREATED', 'notification_template', result.insertId, `${cleanKey} (${name})`);
    res.status(201).json({ template: rows[0], message: 'Notification template created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'A notification template with this key already exists.' });
    }
    res.status(500).json({ message: 'Failed to create notification template', error: err.message });
  }
});

router.put('/notifications/:id', authenticate, requirePermission('mod:settings_notifications', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, is_enabled, notify_admin, recipient_emails, subject, body } = req.body || {};
    if (!subject || !String(subject).trim() || !body || !String(body).trim()) {
      return res.status(400).json({ message: 'Email Subject and Content / Body are required' });
    }

    const [existing] = await pool.query('SELECT * FROM notification_templates WHERE id = ?', [id]);
    if (!existing.length) {
      return res.status(404).json({ message: 'Notification template not found' });
    }

    await pool.query(
      `UPDATE notification_templates
       SET name = ?, description = ?, is_enabled = ?, notify_admin = ?, recipient_emails = ?, subject = ?, body = ?
       WHERE id = ?`,
      [
        name ? String(name).trim() : existing[0].name,
        description !== undefined ? (description ? String(description).trim() : null) : existing[0].description,
        is_enabled ? 1 : 0,
        notify_admin === false ? 0 : 1,
        recipient_emails ? String(recipient_emails).trim() : null,
        String(subject).trim(),
        String(body),
        id
      ]
    );

    const [rows] = await pool.query('SELECT * FROM notification_templates WHERE id = ?', [id]);
    await recordAudit(req.user, 'NOTIFICATION_TEMPLATE_UPDATED', 'notification_template', id, `Updated ${existing[0].template_key}`);
    res.json({ template: rows[0], message: 'Notification template saved' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save notification template', error: err.message });
  }
});

router.delete('/notifications/:id', authenticate, requirePermission('mod:settings_notifications', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM notification_templates WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Notification template not found' });
    if (rows[0].is_system) {
      return res.status(400).json({ message: 'Built-in event templates cannot be deleted. You can disable or edit them.' });
    }
    await pool.query('DELETE FROM notification_templates WHERE id = ?', [id]);
    await recordAudit(req.user, 'NOTIFICATION_TEMPLATE_DELETED', 'notification_template', id, `Deleted ${rows[0].template_key}`);
    res.json({ message: 'Notification template deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete notification template', error: err.message });
  }
});

router.post('/notifications/:id/test', authenticate, requirePermission('mod:settings_notifications', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { test_to, subject, body } = req.body || {};
    if (!test_to || !String(test_to).trim()) {
      return res.status(400).json({ message: 'Enter a recipient email to send the test notification.' });
    }

    const [smtpRows] = await pool.query('SELECT * FROM smtp_settings WHERE id = 1 LIMIT 1');
    const smtp = smtpRows[0];
    if (!smtp || !smtp.host) {
      return res.status(400).json({ message: 'Please configure SMTP Settings first under Settings → SMTP / Email Settings.' });
    }

    const [tplRows] = await pool.query('SELECT * FROM notification_templates WHERE id = ?', [id]);
    if (!tplRows.length) return res.status(404).json({ message: 'Template not found' });

    const [coRows] = await pool.query('SELECT company_name, tagline, sidebar_color FROM company_settings WHERE id = 1 LIMIT 1');
    const company = coRows[0] || { company_name: 'SK Geo Drill', tagline: 'Vehicle & Export ERP', sidebar_color: '#0F172A' };
    const vars = { ...SAMPLE_TEMPLATE_VARS, company_name: company.company_name || 'SK Geo Drill' };
    const renderedSubject = renderTemplate(subject || tplRows[0].subject, vars);
    const renderedBody = renderTemplate(body || tplRows[0].body, vars);
    const html = buildNotificationHtml({ company, subject: renderedSubject, bodyText: renderedBody });

    const transporter = createTransporter(smtp);
    const senderEmail = smtp.from_email || smtp.username;
    if (!senderEmail) {
      return res.status(400).json({ message: 'From Email or SMTP Username is missing in SMTP Settings.' });
    }

    await transporter.sendMail({
      from: `"${smtp.from_name || company.company_name || 'SK Geo Drill'}" <${senderEmail}>`,
      to: String(test_to).trim(),
      replyTo: smtp.reply_to || undefined,
      subject: renderedSubject,
      text: renderedBody,
      html
    });

    res.json({ message: `Test notification sent to ${String(test_to).trim()}!` });
  } catch (err) {
    res.status(400).json({ message: `Failed to send test notification: ${err.message}` });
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

// Dynamic Custom Field Definitions
router.get('/custom-fields', authenticate, async (req, res) => {
  try {
    const { module, active_only } = req.query;
    const params = [];
    let where = 'WHERE 1=1';
    if (module) {
      where += ' AND module_key = ?';
      params.push(String(module).trim());
    }
    if (active_only === 'true') {
      where += ' AND is_active = 1';
    }
    const [rows] = await pool.query(
      `SELECT * FROM custom_field_definitions ${where} ORDER BY module_key ASC, sort_order ASC, id ASC`,
      params
    );
    res.json({ fields: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load custom fields', error: err.message });
  }
});

router.post('/custom-fields', authenticate, requirePermission('mod:settings_custom_fields', 'owner'), async (req, res) => {
  try {
    const {
      module_key,
      label,
      field_key,
      field_type = 'text',
      options_text,
      is_required = false,
      show_in_table = true,
      show_in_export = true,
      sort_order = 0,
      is_active = true
    } = req.body || {};

    if (!CUSTOM_FIELD_MODULES.includes(module_key)) {
      return res.status(400).json({ message: 'Valid module_key is required' });
    }
    if (!label || !String(label).trim()) {
      return res.status(400).json({ message: 'Field label is required' });
    }
    const cleanType = CUSTOM_FIELD_TYPES.includes(field_type) ? field_type : 'text';
    const cleanKey = (field_key || label)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 75);
    if (!cleanKey) {
      return res.status(400).json({ message: 'Valid field key/label is required' });
    }
    if (cleanType === 'select' && (!options_text || !String(options_text).trim())) {
      return res.status(400).json({ message: 'Provide comma-separated dropdown options for Select type' });
    }

    const [result] = await pool.query(
      `INSERT INTO custom_field_definitions
       (module_key, field_key, label, field_type, options_text, is_required, show_in_table, show_in_export, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        module_key,
        cleanKey,
        String(label).trim(),
        cleanType,
        options_text ? String(options_text).trim() : null,
        is_required ? 1 : 0,
        show_in_table ? 1 : 0,
        show_in_export ? 1 : 0,
        Number(sort_order || 0),
        is_active ? 1 : 0
      ]
    );
    const [rows] = await pool.query('SELECT * FROM custom_field_definitions WHERE id = ?', [result.insertId]);
    await recordAudit(req.user, 'CUSTOM_FIELD_CREATED', 'custom_field', result.insertId, `${module_key}.${cleanKey} (${label})`);
    res.status(201).json({ field: rows[0], message: 'Custom field added' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'A custom field with this key already exists for this module.' });
    }
    res.status(500).json({ message: 'Failed to create custom field', error: err.message });
  }
});

router.put('/custom-fields/:id', authenticate, requirePermission('mod:settings_custom_fields', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      label,
      field_type,
      options_text,
      is_required,
      show_in_table,
      show_in_export,
      sort_order,
      is_active
    } = req.body || {};
    if (!label || !String(label).trim()) {
      return res.status(400).json({ message: 'Field label is required' });
    }
    const cleanType = CUSTOM_FIELD_TYPES.includes(field_type) ? field_type : 'text';
    if (cleanType === 'select' && (!options_text || !String(options_text).trim())) {
      return res.status(400).json({ message: 'Provide comma-separated dropdown options for Select type' });
    }
    await pool.query(
      `UPDATE custom_field_definitions
       SET label = ?, field_type = ?, options_text = ?, is_required = ?, show_in_table = ?, show_in_export = ?, sort_order = ?, is_active = ?
       WHERE id = ?`,
      [
        String(label).trim(),
        cleanType,
        options_text ? String(options_text).trim() : null,
        is_required ? 1 : 0,
        show_in_table ? 1 : 0,
        show_in_export ? 1 : 0,
        Number(sort_order || 0),
        is_active ? 1 : 0,
        id
      ]
    );
    const [rows] = await pool.query('SELECT * FROM custom_field_definitions WHERE id = ?', [id]);
    await recordAudit(req.user, 'CUSTOM_FIELD_UPDATED', 'custom_field', id, `Updated ${rows[0]?.module_key}.${rows[0]?.field_key}`);
    res.json({ field: rows[0], message: 'Custom field updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update custom field', error: err.message });
  }
});

router.delete('/custom-fields/:id', authenticate, requirePermission('mod:settings_custom_fields', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT module_key, field_key, label FROM custom_field_definitions WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Custom field not found' });
    await pool.query('DELETE FROM custom_field_definitions WHERE id = ?', [id]);
    await recordAudit(req.user, 'CUSTOM_FIELD_DELETED', 'custom_field', id, `Deleted ${rows[0].module_key}.${rows[0].field_key}`);
    res.json({ message: 'Custom field deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete custom field', error: err.message });
  }
});

module.exports = router;
