const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission } = require('../middleware/auth');
const { generateNextCode, getSetting, ensureStockRow, logStockMovement, generateNextVehicleUnits, getLocalDateString } = require('../utils/helpers');
const { recordAudit } = require('../middleware/audit');
const { notifyPurchaseOrder } = require('../utils/mailer');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

/**
 * Computes itemized and summary taxable, GST, and grand total amounts for a PO.
 */
function calculatePoLineItems(items, defaultGstPercent = 0) {
  const fallbackGst = Math.max(0, Number(defaultGstPercent || 0));
  let subtotalAmount = 0;
  let totalGstAmount = 0;

  const computedItems = items.map((item) => {
    const qty = Math.max(1, Number(item.ordered_qty || 0));
    const cost = Math.max(0, Number(item.unit_cost || 0));
    const hasItemGst = item.gst_percent !== undefined && item.gst_percent !== '' && item.gst_percent !== null;
    const gstPercent = hasItemGst ? Math.max(0, Number(item.gst_percent)) : fallbackGst;
    const baseTotal = Number((qty * cost).toFixed(2));
    const gstAmount = Number(((baseTotal * gstPercent) / 100).toFixed(2));
    const lineTotal = Number((baseTotal + gstAmount).toFixed(2));

    subtotalAmount = Number((subtotalAmount + baseTotal).toFixed(2));
    totalGstAmount = Number((totalGstAmount + gstAmount).toFixed(2));

    return {
      product_id: Number(item.product_id),
      ordered_qty: qty,
      unit_cost: cost,
      gst_percent: gstPercent,
      gst_amount: gstAmount,
      line_total: lineTotal
    };
  });

  const totalAmount = Number((subtotalAmount + totalGstAmount).toFixed(2));
  const effectiveGstPercent = subtotalAmount > 0
    ? Number(((totalGstAmount / subtotalAmount) * 100).toFixed(2))
    : fallbackGst;

  return { computedItems, subtotalAmount, gstPercent: effectiveGstPercent, gstAmount: totalGstAmount, totalAmount };
}

router.get('/', authenticate, requirePermission(['mod:purchase_orders', 'mod:expenses_purchase'], 'owner', 'india_manager'), async (req, res) => {
  try {
    const { status, supplier_id } = req.query;
    const params = [];
    let where = 'WHERE 1=1';
    if (status) {
      where += ' AND po.status = ?';
      params.push(status);
    }
    if (supplier_id) {
      where += ' AND po.supplier_id = ?';
      params.push(Number(supplier_id));
    }

    const [orders] = await pool.query(`
      SELECT po.*, s.name AS supplier_name, s.code AS supplier_code,
             s.contact_person AS supplier_contact, s.phone AS supplier_phone,
             s.email AS supplier_email, s.address AS supplier_address,
             s.city AS supplier_city, s.country AS supplier_country,
             l.name AS destination_name, l.address AS destination_address,
             l.city AS destination_city, l.country AS destination_country,
             u.name AS created_by_name
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN locations l ON po.destination_location_id = l.id
      LEFT JOIN users u ON po.created_by = u.id
      ${where}
      ORDER BY po.created_at DESC
    `, params);

    if (orders.length) {
      const ids = orders.map((o) => o.id);
      const [items] = await pool.query(`
        SELECT poi.*, p.sku, p.name AS product_name, p.category, p.unit, p.requires_serial
        FROM po_items poi
        JOIN products p ON poi.product_id = p.id
        WHERE poi.po_id IN (?)
      `, [ids]);

      const byPo = {};
      for (const it of items) {
        if (!byPo[it.po_id]) byPo[it.po_id] = [];
        byPo[it.po_id].push(it);
      }
      for (const o of orders) {
        o.items = byPo[o.id] || [];
      }
    }

    res.json({ purchaseOrders: attachCustomFields(orders) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load purchase orders', error: err.message });
  }
});

router.post('/', authenticate, requirePermission('mod:purchase_orders', 'owner', 'india_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { supplier_id, destination_location_id, order_date, expected_date, status, currency, gst_percent, notes, items, custom_fields } = req.body;
    if (!supplier_id || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'Supplier and at least one item are required' });
    }

    const cfJson = await prepareCustomFields('purchase_orders', custom_fields, null, conn);

    let destId = destination_location_id ? Number(destination_location_id) : null;
    if (!destId) {
      const [hub] = await conn.query("SELECT id FROM locations WHERE type = 'india_hub' LIMIT 1");
      destId = hub[0]?.id || 1;
    }

    const prefix = await getSetting('po_prefix', 'PO-2026-');
    const poNumber = await generateNextCode('purchase_orders', 'po_number', prefix);

    const totals = calculatePoLineItems(items, gst_percent);

    await conn.beginTransaction();
    const [poRes] = await conn.query(
      `INSERT INTO purchase_orders (po_number, supplier_id, destination_location_id, status, order_date, expected_date, currency, subtotal_amount, gst_percent, gst_amount, total_amount, notes, custom_fields, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        poNumber,
        Number(supplier_id),
        destId,
        status || 'ordered',
        order_date || getLocalDateString(),
        expected_date || null,
        currency || 'INR',
        totals.subtotalAmount,
        totals.gstPercent,
        totals.gstAmount,
        totals.totalAmount,
        notes || null,
        cfJson,
        req.user.id
      ]
    );

    const poId = poRes.insertId;
    for (const item of totals.computedItems) {
      await conn.query(
        `INSERT INTO po_items (po_id, product_id, ordered_qty, received_qty, unit_cost, gst_percent, gst_amount, line_total)
         VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
        [poId, item.product_id, item.ordered_qty, item.unit_cost, item.gst_percent, item.gst_amount, item.line_total]
      );
    }

    await conn.commit();
    await recordAudit(req.user, 'PO_CREATED', 'purchase_order', poId, `${poNumber} created (${totals.totalAmount} incl. GST)`);
    notifyPurchaseOrder(poId, 'po_created', req.user.name);
    res.status(201).json({ id: poId, po_number: poNumber, message: 'Purchase Order created' });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to create PO', error: err.message });
  } finally {
    conn.release();
  }
});

/**
 * Updates items, quantities, GST, or metadata of an unreceived PO and recalculates totals.
 */
router.put('/:id', authenticate, requirePermission('mod:purchase_orders', 'owner', 'india_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const poId = Number(req.params.id);
    const { supplier_id, expected_date, currency, gst_percent, notes, items, custom_fields } = req.body;
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'At least one product line is required' });
    }

    await conn.beginTransaction();
    const [pos] = await conn.query('SELECT * FROM purchase_orders WHERE id = ? FOR UPDATE', [poId]);
    if (!pos.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Purchase order not found' });
    }
    const existingPo = pos[0];
    if (!['draft', 'ordered', 'in_transit'].includes(existingPo.status)) {
      await conn.rollback();
      return res.status(400).json({ message: 'Only unreceived Purchase Orders can be edited' });
    }

    const cfJson = custom_fields !== undefined
      ? await prepareCustomFields('purchase_orders', custom_fields, existingPo.custom_fields, conn)
      : existingPo.custom_fields;

    const totals = calculatePoLineItems(items, gst_percent);
    await conn.query(
      `UPDATE purchase_orders
       SET supplier_id = ?, expected_date = ?, currency = ?, subtotal_amount = ?, gst_percent = ?, gst_amount = ?, total_amount = ?, notes = ?, custom_fields = ?
       WHERE id = ?`,
      [
        supplier_id ? Number(supplier_id) : existingPo.supplier_id,
        expected_date || null,
        currency || existingPo.currency,
        totals.subtotalAmount,
        totals.gstPercent,
        totals.gstAmount,
        totals.totalAmount,
        notes ?? existingPo.notes,
        cfJson,
        poId
      ]
    );

    await conn.query('DELETE FROM po_items WHERE po_id = ?', [poId]);
    for (const item of totals.computedItems) {
      await conn.query(
        `INSERT INTO po_items (po_id, product_id, ordered_qty, received_qty, unit_cost, gst_percent, gst_amount, line_total)
         VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
        [poId, item.product_id, item.ordered_qty, item.unit_cost, item.gst_percent, item.gst_amount, item.line_total]
      );
    }

    await conn.commit();
    await recordAudit(req.user, 'PO_UPDATED', 'purchase_order', poId, `${existingPo.po_number} updated (${totals.totalAmount} incl. GST)`);
    res.json({ message: 'Purchase Order updated', total_amount: totals.totalAmount });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update PO', error: err.message });
  } finally {
    conn.release();
  }
});

router.patch('/:id/status', authenticate, requirePermission('mod:purchase_orders', 'owner', 'india_manager'), async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['draft', 'ordered', 'in_transit', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Invalid status transition' });
    }
    await pool.query('UPDATE purchase_orders SET status = ? WHERE id = ?', [status, Number(req.params.id)]);
    await recordAudit(req.user, 'PO_STATUS_UPDATED', 'purchase_order', Number(req.params.id), `Status -> ${status}`);
    res.json({ message: 'PO status updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update PO status', error: err.message });
  }
});

/**
 * Receive Goods into India Main Hub (supports partial or full receipt + vehicle chassis numbers).
 */
router.post('/:id/receive', authenticate, requirePermission('mod:purchase_orders', 'owner', 'india_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const poId = Number(req.params.id);
    const { items } = req.body; // [{ po_item_id, receive_qty, serial_numbers?: string[] }]

    await conn.beginTransaction();
    const [pos] = await conn.query('SELECT * FROM purchase_orders WHERE id = ? FOR UPDATE', [poId]);
    if (!pos.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Purchase order not found' });
    }
    const po = pos[0];
    if (po.status === 'received' || po.status === 'cancelled') {
      await conn.rollback();
      return res.status(400).json({ message: `PO is already ${po.status}` });
    }

    const [poItems] = await conn.query(
      `SELECT poi.*, p.category, p.sku, p.requires_serial
       FROM po_items poi
       JOIN products p ON poi.product_id = p.id
       WHERE poi.po_id = ? FOR UPDATE`,
      [poId]
    );

    const receiveMap = new Map();
    if (Array.isArray(items) && items.length) {
      for (const it of items) {
        receiveMap.set(Number(it.po_item_id), it);
      }
    } else {
      // Receive all remaining quantities if no custom payload sent
      for (const pi of poItems) {
        receiveMap.set(pi.id, { po_item_id: pi.id, receive_qty: pi.ordered_qty - pi.received_qty });
      }
    }

    let anyReceived = false;
    for (const pi of poItems) {
      const reqItem = receiveMap.get(pi.id);
      if (!reqItem) continue;
      const qtyToReceive = Number(reqItem.receive_qty || 0);
      if (qtyToReceive <= 0) continue;

      const remaining = Number(pi.ordered_qty) - Number(pi.received_qty);
      if (qtyToReceive > remaining) {
        await conn.rollback();
        return res.status(400).json({ message: `Receive qty exceeds remaining ordered qty for SKU ${pi.sku}` });
      }

      anyReceived = true;
      await conn.query('UPDATE po_items SET received_qty = received_qty + ? WHERE id = ?', [qtyToReceive, pi.id]);
      await ensureStockRow(conn, po.destination_location_id, pi.product_id);
      await conn.query(
        'UPDATE inventory_stock SET available_qty = available_qty + ? WHERE location_id = ? AND product_id = ?',
        [qtyToReceive, po.destination_location_id, pi.product_id]
      );

      if (pi.requires_serial) {
        const serials = Array.isArray(reqItem.serial_numbers) ? reqItem.serial_numbers.filter(Boolean) : [];
        const generatedUnits = await generateNextVehicleUnits(conn, pi.product_id, pi.sku, qtyToReceive, serials);
        for (const unit of generatedUnits) {
          await conn.query(
            `INSERT INTO vehicle_units (product_id, chassis_no, serial_no, current_location_id, status, po_id)
             VALUES (?, ?, ?, ?, 'in_stock', ?)`,
            [pi.product_id, unit.chassisNo, unit.serialNo, po.destination_location_id, poId]
          );
        }
      }

      await logStockMovement(conn, {
        locationId: po.destination_location_id,
        productId: pi.product_id,
        movementType: 'po_receipt',
        qtyChange: qtyToReceive,
        referenceType: 'purchase_order',
        referenceId: poId,
        referenceCode: po.po_number,
        remarks: `Received against ${po.po_number}`,
        userId: req.user.id
      });
    }

    if (!anyReceived) {
      await conn.rollback();
      return res.status(400).json({ message: 'Specify at least 1 quantity to receive' });
    }

    const [updatedItems] = await conn.query('SELECT ordered_qty, received_qty FROM po_items WHERE po_id = ?', [poId]);
    const allDone = updatedItems.every((x) => Number(x.received_qty) >= Number(x.ordered_qty));
    const newStatus = allDone ? 'received' : 'partially_received';

    await conn.query(
      'UPDATE purchase_orders SET status = ?, received_date = NOW() WHERE id = ?',
      [newStatus, poId]
    );

    await conn.commit();
    await recordAudit(req.user, 'PO_RECEIVED', 'purchase_order', poId, `${po.po_number} marked ${newStatus}`);
    notifyPurchaseOrder(poId, 'po_received', req.user.name);
    res.json({ message: `PO marked ${newStatus}`, status: newStatus });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Failed to receive PO', error: err.message });
  } finally {
    conn.release();
  }
});

router.delete('/:id', authenticate, requirePermission('mod:purchase_orders', 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT status, po_number FROM purchase_orders WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Purchase order not found' });
    if (['received', 'partially_received'].includes(rows[0].status)) {
      return res.status(400).json({ message: 'Received Purchase Orders cannot be deleted because stock was already added.' });
    }
    await pool.query('DELETE FROM purchase_orders WHERE id = ?', [id]);
    await recordAudit(req.user, 'PO_DELETED', 'purchase_order', id, `Deleted ${rows[0].po_number}`);
    res.json({ message: 'Purchase Order deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete PO', error: err.message });
  }
});

module.exports = router;
