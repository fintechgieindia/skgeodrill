const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { recordAudit } = require('../middleware/audit');

const router = express.Router();

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_LOGIN_FAILURES = 10;
const loginFailures = new Map();

function getRateLimitKey(req, email) {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  return `${ip}:${String(email || '').trim().toLowerCase()}`;
}

function recordFailedAttempt(key) {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const rateKey = getRateLimitKey(req, email);
    const attempt = loginFailures.get(rateKey);
    if (attempt && Date.now() - attempt.firstAt <= LOGIN_WINDOW_MS && attempt.count >= MAX_LOGIN_FAILURES) {
      return res.status(429).json({ message: 'Too many failed login attempts. Please try again in 5 minutes.' });
    }

    const [rows] = await pool.query(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, r.permissions,
              l.name AS location_name, l.type AS location_type, l.code AS location_code, l.currency AS location_currency
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN locations l ON u.location_id = l.id
       WHERE u.email = ?`,
      [email.trim().toLowerCase()]
    );

    if (!rows.length) {
      recordFailedAttempt(rateKey);
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const user = rows[0];
    if (!user.is_active) {
      return res.status(403).json({ message: 'Account is deactivated. Contact Admin.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      recordFailedAttempt(rateKey);
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    loginFailures.delete(rateKey);
    await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
    await recordAudit(user, 'USER_LOGIN', 'user', user.id, `Logged in from role ${user.role_code}`);

    const token = jwt.sign(
      { id: user.id, role_code: user.role_code, location_id: user.location_id },
      process.env.JWT_SECRET || 'dev_secret',
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    let permissions = user.permissions;
    if (typeof permissions === 'string') {
      try { permissions = JSON.parse(permissions); } catch { permissions = []; }
    }

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role_id: user.role_id,
        role_code: user.role_code,
        role_name: user.role_name,
        permissions,
        location_id: user.location_id,
        location_name: user.location_name,
        location_type: user.location_type,
        location_code: user.location_code,
        location_currency: user.location_currency
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Login failed', error: err.message });
  }
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user });
});

router.put('/profile', authenticate, async (req, res) => {
  try {
    const { name, phone, email, newPassword } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Full name is required' });
    }

    const isAdmin = req.user.role_code === 'owner';
    if (!isAdmin && ((email !== undefined && String(email).trim().toLowerCase() !== String(req.user.email).toLowerCase()) || newPassword)) {
      return res.status(403).json({ message: 'Only Admin can change username/email or password.' });
    }

    const updates = ['name = ?', 'phone = ?'];
    const values = [String(name).trim(), phone ? String(phone).trim() : null];

    if (isAdmin && email !== undefined) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!cleanEmail) {
        return res.status(400).json({ message: 'Username / Email cannot be empty' });
      }
      updates.push('email = ?');
      values.push(cleanEmail);
    }

    if (isAdmin && newPassword) {
      if (String(newPassword).length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters' });
      }
      const hash = await bcrypt.hash(String(newPassword), 10);
      updates.push('password_hash = ?');
      values.push(hash);
    }

    values.push(req.user.id);
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values);

    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role_id, u.location_id, u.is_active,
              r.code AS role_code, r.name AS role_name, r.permissions,
              l.name AS location_name, l.type AS location_type, l.code AS location_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN locations l ON u.location_id = l.id
       WHERE u.id = ?`,
      [req.user.id]
    );
    const updatedUser = rows[0];
    if (typeof updatedUser.permissions === 'string') {
      try { updatedUser.permissions = JSON.parse(updatedUser.permissions); } catch { updatedUser.permissions = []; }
    }

    await recordAudit(req.user, 'PROFILE_UPDATED', 'user', req.user.id, `Updated own profile (${updatedUser.email})`);
    res.json({ user: updatedUser, message: 'Profile updated successfully' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Username / Email "${req.body.email}" is already in use.` });
    }
    res.status(500).json({ message: 'Failed to update profile', error: err.message });
  }
});

router.post('/change-password', authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== 'owner') {
      return res.status(403).json({ message: 'Only Admin can change passwords.' });
    }
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Provide current password and new password (min 6 chars)' });
    }
    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const ok = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!ok) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update password', error: err.message });
  }
});

module.exports = router;
