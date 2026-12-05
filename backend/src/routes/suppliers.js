const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission } = require('../middleware/auth');
const { recordAudit } = require('../middleware/audit');
const { buildPartialUpdate } = require('../utils/helpers');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

router.get('/', authenticate, requirePermission(['mod:suppliers', 'mod:purchase_orders'], 'owner', 'india_manager'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT s.*,
             (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id) AS total_orders
      FROM suppliers s
      ORDER BY s.name
    `);
    res.json({ suppliers: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load suppliers', error: err.message });
  }
});

router.post('/', authenticate, requirePermission('mod:suppliers', 'owner', 'india_manager'), async (req, res) => {
  try {
    const { code, name, contact_person, email, phone, country, city, address, currency, lead_time_days, custom_fields } = req.body;
    if (!code || !name) {
      return res.status(400).json({ message: 'Supplier code and name are required' });
    }
    const cfJson = await prepareCustomFields('suppliers', custom_fields);
    const [result] = await pool.query(
      `INSERT INTO suppliers (code, name, contact_person, email, phone, country, city, address, currency, lead_time_days, custom_fields)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code.trim().toUpperCase(), name.trim(), contact_person || null, email || null, phone || null, country || 'India', city || null, address || null, currency || 'INR', Number(lead_time_days || 14), cfJson]
    );
    await recordAudit(req.user, 'SUPPLIER_CREATED', 'supplier', result.insertId, name);
    res.status(201).json({ id: result.insertId, message: 'Supplier added' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Supplier code "${req.body.code}" already exists.` });
    }
    res.status(500).json({ message: 'Failed to create supplier', error: err.message });
  }
});

router.put('/:id', authenticate, requirePermission('mod:suppliers', 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { clauses, values } = buildPartialUpdate(req.body, {
      name: 'string',
      contact_person: 'nullable',
      email: 'nullable',
      phone: 'nullable',
      country: 'nullable',
      city: 'nullable',
      address: 'nullable',
      currency: 'string',
      lead_time_days: 'number',
      is_active: 'bool'
    });
    if (req.body.custom_fields !== undefined) {
      const [existing] = await pool.query('SELECT custom_fields FROM suppliers WHERE id = ?', [id]);
      const cfJson = await prepareCustomFields('suppliers', req.body.custom_fields, existing[0]?.custom_fields);
      clauses.push('`custom_fields` = ?');
      values.push(cfJson);
    }
    if (!clauses.length) {
      return res.status(400).json({ message: 'No fields provided to update' });
    }
    values.push(id);
    await pool.query(`UPDATE suppliers SET ${clauses.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'Supplier updated' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update supplier', error: err.message });
  }
});

router.delete('/:id', authenticate, requirePermission('mod:suppliers', 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM suppliers WHERE id = ?', [id]);
    await recordAudit(req.user, 'SUPPLIER_DELETED', 'supplier', id, `Deleted supplier ${id}`);
    res.json({ message: 'Supplier deleted' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      await pool.query('UPDATE suppliers SET is_active = 0 WHERE id = ?', [Number(req.params.id)]);
      return res.json({ message: 'Supplier has existing Purchase Orders, so it was deactivated instead of deleted.', deactivated: true });
    }
    res.status(500).json({ message: 'Failed to delete supplier', error: err.message });
  }
});

module.exports = router;
