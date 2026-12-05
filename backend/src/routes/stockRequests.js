const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission, isWarehouseScoped } = require('../middleware/auth');
const { generateNextCode, getSetting } = require('../utils/helpers');
const { recordAudit } = require('../middleware/audit');
const { notifyStockRequest } = require('../utils/mailer');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { status } = req.query;
    const params = [];
    let where = 'WHERE 1=1';

    if (scopedLocId) {
      where += ' AND (sr.requesting_location_id = ? OR sr.target_source_location_id = ?)';
      params.push(scopedLocId, scopedLocId);
    }
    if (status) {
      where += ' AND sr.status = ?';
      params.push(status);
    }

    const [requests] = await pool.query(`
      SELECT sr.*, rl.name AS requesting_location_name, sl.name AS source_location_name,
             ru.name AS requested_by_name, rv.name AS reviewed_by_name
      FROM stock_requests sr
      JOIN locations rl ON sr.requesting_location_id = rl.id
      JOIN locations sl ON sr.target_source_location_id = sl.id
      LEFT JOIN users ru ON sr.requested_by = ru.id
      LEFT JOIN users rv ON sr.reviewed_by = rv.id
      ${where}
      ORDER BY sr.created_at DESC
    `, params);

    if (requests.length) {
      const ids = requests.map((r) => r.id);
      const [items] = await pool.query(`
        SELECT sri.*, p.sku, p.name AS product_name, p.category, p.unit
        FROM stock_request_items sri
        JOIN products p ON sri.product_id = p.id
        WHERE sri.request_id IN (?)
      `, [ids]);

      const byReq = {};
      for (const it of items) {
        if (!byReq[it.request_id]) byReq[it.request_id] = [];
        byReq[it.request_id].push(it);
      }
      for (const r of requests) {
        r.items = byReq[r.id] || [];
      }
    }

    res.json({ requests: attachCustomFields(requests) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load stock requests', error: err.message });
  }
});

router.post('/', authenticate, requirePermission(['mod:stock_requests', 'mod:transfers_exports'], 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { requesting_location_id, target_source_location_id, priority, needed_by, notes, items, custom_fields } = req.body;
    const reqLocId = isWarehouseScoped(req.user) ? req.user.location_id : Number(requesting_location_id);

    if (!reqLocId || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'Requesting location and at least one item are required' });
    }

    const cfJson = await prepareCustomFields('stock_requests', custom_fields, null, conn);

    let sourceLocId = target_source_location_id ? Number(target_source_location_id) : null;
    if (!sourceLocId) {
      const [hub] = await conn.query("SELECT id FROM locations WHERE type = 'india_hub' LIMIT 1");
      sourceLocId = hub[0]?.id || 1;
    }

    const prefix = await getSetting('request_prefix', 'REQ-2026-');
    const requestNumber = await generateNextCode('stock_requests', 'request_number', prefix);

    await conn.beginTransaction();
    const [srRes] = await conn.query(
      `INSERT INTO stock_requests (request_number, requesting_location_id, target_source_location_id, status, priority, needed_by, notes, custom_fields, requested_by)
       VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
      [requestNumber, reqLocId, sourceLocId, priority || 'normal', needed_by || null, notes || null, cfJson, req.user.id]
    );

    const requestId = srRes.insertId;
    for (const item of items) {
      await conn.query(
        'INSERT INTO stock_request_items (request_id, product_id, requested_qty) VALUES (?, ?, ?)',
        [requestId, Number(item.product_id), Number(item.requested_qty)]
      );
    }

    await conn.commit();
    await recordAudit(req.user, 'STOCK_REQUEST_CREATED', 'stock_request', requestId, `${requestNumber} submitted`);
    notifyStockRequest(requestId, 'stock_request_created', req.user.name);
    res.status(201).json({ id: requestId, request_number: requestNumber, message: 'Stock request submitted' });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to create stock request', error: err.message });
  } finally {
    conn.release();
  }
});

router.put('/:id', authenticate, requirePermission(['mod:stock_requests', 'mod:transfers_exports'], 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const [existingRows] = await conn.query('SELECT * FROM stock_requests WHERE id = ?', [id]);
    if (!existingRows.length) return res.status(404).json({ message: 'Stock request not found' });

    const existing = existingRows[0];
    if (isWarehouseScoped(req.user) && existing.requesting_location_id !== req.user.location_id) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending stock requests can be edited.' });
    }

    const { requesting_location_id, priority, needed_by, notes, items, custom_fields } = req.body;
    const reqLocId = isWarehouseScoped(req.user)
      ? req.user.location_id
      : Number(requesting_location_id || existing.requesting_location_id);

    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'At least one item is required' });
    }

    const cfJson = custom_fields !== undefined
      ? await prepareCustomFields('stock_requests', custom_fields, existing.custom_fields, conn)
      : existing.custom_fields;

    await conn.beginTransaction();
    await conn.query(
      `UPDATE stock_requests
       SET requesting_location_id = ?, priority = ?, needed_by = ?, notes = ?, custom_fields = ?
       WHERE id = ?`,
      [reqLocId, priority || existing.priority, needed_by || null, notes ?? null, cfJson, id]
    );
    await conn.query('DELETE FROM stock_request_items WHERE request_id = ?', [id]);
    for (const item of items) {
      await conn.query(
        'INSERT INTO stock_request_items (request_id, product_id, requested_qty) VALUES (?, ?, ?)',
        [id, Number(item.product_id), Number(item.requested_qty)]
      );
    }
    await conn.commit();
    await recordAudit(req.user, 'STOCK_REQUEST_UPDATED', 'stock_request', id, `Updated ${existing.request_number}`);
    res.json({ message: 'Stock request updated' });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update stock request', error: err.message });
  } finally {
    conn.release();
  }
});

router.patch('/:id/review', authenticate, requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'requests:review'], 'owner', 'india_manager'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['approved', 'rejected', 'fulfilled'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }
    await pool.query(
      'UPDATE stock_requests SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?',
      [status, req.user.id, Number(req.params.id)]
    );
    await recordAudit(req.user, 'STOCK_REQUEST_REVIEWED', 'stock_request', Number(req.params.id), `Status -> ${status}`);
    notifyStockRequest(Number(req.params.id), 'stock_request_reviewed', req.user.name);
    res.json({ message: `Stock request marked ${status}` });
  } catch (err) {
    res.status(500).json({ message: 'Failed to review request', error: err.message });
  }
});

router.delete('/:id', authenticate, requirePermission(['mod:stock_requests', 'mod:transfers_exports'], 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT status, requesting_location_id, request_number FROM stock_requests WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Stock request not found' });
    if (isWarehouseScoped(req.user) && rows[0].requesting_location_id !== req.user.location_id) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    if (rows[0].status === 'fulfilled') {
      return res.status(400).json({ message: 'Fulfilled stock requests cannot be deleted.' });
    }
    await pool.query('DELETE FROM stock_requests WHERE id = ?', [id]);
    await recordAudit(req.user, 'STOCK_REQUEST_DELETED', 'stock_request', id, `Deleted ${rows[0].request_number}`);
    res.json({ message: 'Stock request deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete stock request', error: err.message });
  }
});

module.exports = router;
