const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission, isWarehouseScoped } = require('../middleware/auth');
const { generateNextCode, getSetting, ensureStockRow, logStockMovement, getLocalDateString } = require('../utils/helpers');
const { recordAudit } = require('../middleware/audit');
const { notifyTransfer } = require('../utils/mailer');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

// Transport Modes (Dynamic)
router.get('/transport-modes', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT tm.*,
             (SELECT COUNT(*) FROM transfers t WHERE t.transport_mode = tm.code) AS usage_count
      FROM transport_modes tm
      ORDER BY tm.is_system DESC, tm.name ASC
    `);
    res.json({ modes: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load transport modes', error: err.message });
  }
});

router.post(
  '/transport-modes',
  authenticate,
  requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager', 'warehouse_manager'),
  async (req, res) => {
    try {
      const { name, code } = req.body;
      if (!name || !name.trim()) {
        return res.status(400).json({ message: 'Transport mode name is required' });
      }
      const cleanCode = (code || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      if (!cleanCode) {
        return res.status(400).json({ message: 'Valid transport mode name is required' });
      }
      const [result] = await pool.query(
        'INSERT INTO transport_modes (code, name, is_system) VALUES (?, ?, 0)',
        [cleanCode, name.trim()]
      );
      await recordAudit(req.user, 'TRANSPORT_MODE_CREATED', 'transport_mode', result.insertId, `${cleanCode} - ${name.trim()}`);
      res.status(201).json({ id: result.insertId, code: cleanCode, name: name.trim(), message: 'Transport mode added' });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ message: 'This transport mode already exists' });
      }
      res.status(500).json({ message: 'Failed to create transport mode', error: err.message });
    }
  }
);

router.put(
  '/transport-modes/:id',
  authenticate,
  requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager', 'warehouse_manager'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { name } = req.body;
      if (!name || !name.trim()) {
        return res.status(400).json({ message: 'Transport mode name is required' });
      }
      await pool.query('UPDATE transport_modes SET name = ? WHERE id = ?', [name.trim(), id]);
      await recordAudit(req.user, 'TRANSPORT_MODE_UPDATED', 'transport_mode', id, `Renamed to ${name.trim()}`);
      res.json({ message: 'Transport mode updated' });
    } catch (err) {
      res.status(500).json({ message: 'Failed to update transport mode', error: err.message });
    }
  }
);

router.delete(
  '/transport-modes/:id',
  authenticate,
  requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager', 'warehouse_manager'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [rows] = await pool.query('SELECT * FROM transport_modes WHERE id = ?', [id]);
      if (!rows.length) return res.status(404).json({ message: 'Transport mode not found' });

      const [inUse] = await pool.query('SELECT COUNT(*) AS cnt FROM transfers WHERE transport_mode = ?', [rows[0].code]);
      if (Number(inUse[0]?.cnt || 0) > 0) {
        return res.status(400).json({
          message: `Cannot delete "${rows[0].name}" because ${inUse[0].cnt} transfer(s) use this transport mode.`
        });
      }

      await pool.query('DELETE FROM transport_modes WHERE id = ?', [id]);
      await recordAudit(req.user, 'TRANSPORT_MODE_DELETED', 'transport_mode', id, `Deleted ${rows[0].code}`);
      res.json({ message: 'Transport mode deleted' });
    } catch (err) {
      res.status(500).json({ message: 'Failed to delete transport mode', error: err.message });
    }
  }
);

router.get('/', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { transfer_type, status, location_id } = req.query;

    const params = [];
    let where = 'WHERE 1=1';

    if (scopedLocId) {
      where += " AND (t.from_location_id = ? OR (t.to_location_id = ? AND t.status NOT IN ('pending_approval', 'approved')))";
      params.push(scopedLocId, scopedLocId);
    } else if (location_id) {
      where += ' AND (t.from_location_id = ? OR t.to_location_id = ?)';
      params.push(Number(location_id), Number(location_id));
    }

    if (transfer_type) {
      where += ' AND t.transfer_type = ?';
      params.push(transfer_type);
    }
    if (status) {
      where += ' AND t.status = ?';
      params.push(status);
    }

    const [transfers] = await pool.query(`
      SELECT t.*,
             fl.name AS from_location_name, fl.code AS from_location_code, fl.type AS from_location_type,
             tl.name AS to_location_name, tl.code AS to_location_code, tl.type AS to_location_type,
             cu.name AS created_by_name, ru.name AS received_by_name,
             vu.chassis_no AS target_vehicle_chassis, vu.serial_no AS target_vehicle_serial,
             tvp.name AS target_vehicle_name, tvp.sku AS target_vehicle_sku, tvp.vehicle_model AS target_vehicle_model,
             COALESCE((SELECT SUM(e.amount_inr) FROM expenses e WHERE e.transfer_id = t.id), 0) AS total_expense_inr
      FROM transfers t
      JOIN locations fl ON t.from_location_id = fl.id
      JOIN locations tl ON t.to_location_id = tl.id
      LEFT JOIN users cu ON t.created_by = cu.id
      LEFT JOIN users ru ON t.received_by = ru.id
      LEFT JOIN vehicle_units vu ON t.target_vehicle_unit_id = vu.id
      LEFT JOIN products tvp ON COALESCE(vu.product_id, t.target_vehicle_product_id) = tvp.id
      ${where}
      ORDER BY t.created_at DESC
    `, params);

    if (transfers.length) {
      const ids = transfers.map((t) => t.id);
      const [items] = await pool.query(`
        SELECT ti.*, p.sku, p.name AS product_name, p.category, p.unit, p.requires_serial
        FROM transfer_items ti
        JOIN products p ON ti.product_id = p.id
        WHERE ti.transfer_id IN (?)
      `, [ids]);

      const byTr = {};
      for (const it of items) {
        if (typeof it.serial_numbers === 'string') {
          try { it.serial_numbers = JSON.parse(it.serial_numbers); } catch { /* ignore */ }
        }
        if (!byTr[it.transfer_id]) byTr[it.transfer_id] = [];
        byTr[it.transfer_id].push(it);
      }
      for (const t of transfers) {
        t.items = byTr[t.id] || [];
      }
    }

    res.json({ transfers: attachCustomFields(transfers) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load transfers', error: err.message });
  }
});

/**
 * Deducts source stock, updates serialized vehicle units, increments destination stock/in_transit,
 * and logs the outbound movement inside an open DB transaction.
 */
async function dispatchTransferItemStock(conn, {
  transferId,
  transferNumber,
  fromLocId,
  toLocId,
  destType,
  targetStatus,
  prodId,
  qty,
  serialNumbers,
  userId,
  remarks
}) {
  let selectedSerials = Array.isArray(serialNumbers) ? serialNumbers.filter(Boolean) : [];
  const [prodRows] = await conn.query('SELECT requires_serial FROM products WHERE id = ?', [prodId]);
  if (prodRows[0]?.requires_serial) {
    const unitStatus = targetStatus === 'in_transit'
      ? 'in_transit'
      : (destType === 'mining_area' ? 'deployed_mining' : 'in_stock');

    if (selectedSerials.length) {
      await conn.query(
        `UPDATE vehicle_units SET status = ?, current_location_id = ?, last_transfer_id = ?
         WHERE product_id = ? AND chassis_no IN (?) AND current_location_id = ?`,
        [unitStatus, toLocId, transferId, prodId, selectedSerials, fromLocId]
      );
    } else {
      const [autoUnits] = await conn.query(
        `SELECT id, chassis_no FROM vehicle_units
         WHERE product_id = ? AND current_location_id = ? AND status = 'in_stock'
         ORDER BY id ASC LIMIT ? FOR UPDATE`,
        [prodId, fromLocId, qty]
      );
      selectedSerials = autoUnits.map((u) => u.chassis_no);
      if (autoUnits.length) {
        await conn.query(
          `UPDATE vehicle_units SET status = ?, current_location_id = ?, last_transfer_id = ?
           WHERE id IN (?)`,
          [unitStatus, toLocId, transferId, autoUnits.map((u) => u.id)]
        );
      }
    }
  }

  await conn.query(
    'UPDATE inventory_stock SET available_qty = available_qty - ? WHERE location_id = ? AND product_id = ?',
    [qty, fromLocId, prodId]
  );
  await ensureStockRow(conn, toLocId, prodId);

  if (targetStatus === 'in_transit') {
    await conn.query(
      'UPDATE inventory_stock SET in_transit_qty = in_transit_qty + ? WHERE location_id = ? AND product_id = ?',
      [qty, toLocId, prodId]
    );
  } else {
    await conn.query(
      'UPDATE inventory_stock SET available_qty = available_qty + ? WHERE location_id = ? AND product_id = ?',
      [qty, toLocId, prodId]
    );
  }

  await logStockMovement(conn, {
    locationId: fromLocId,
    productId: prodId,
    movementType: 'transfer_out',
    qtyChange: -qty,
    referenceType: 'transfer',
    referenceId: transferId,
    referenceCode: transferNumber,
    remarks: remarks || `Dispatched to location ${toLocId}`,
    userId
  });

  return selectedSerials;
}

/**
 * Create Export / Mining Dispatch / Warehouse-to-Warehouse Transfer.
 */
router.post('/', authenticate, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      transfer_type, from_location_id, to_location_id,
      dispatch_date, expected_arrival_date, transport_mode,
      tracking_number, container_or_awb, request_id,
      target_vehicle_unit_id, target_vehicle_product_id,
      notes, items, custom_fields
    } = req.body;

    if (!transfer_type || !to_location_id || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'Transfer type, destination, and items are required' });
    }

    let fromLocId = Number(from_location_id);
    if (isWarehouseScoped(req.user)) {
      if (transfer_type !== 'warehouse_to_warehouse') {
        return res.status(403).json({ message: 'Warehouse managers can only initiate warehouse-to-warehouse transfers' });
      }
      fromLocId = req.user.location_id;
    } else if (!fromLocId && (transfer_type === 'india_to_warehouse' || transfer_type === 'india_to_mining')) {
      const [hub] = await conn.query("SELECT id FROM locations WHERE type = 'india_hub' LIMIT 1");
      fromLocId = hub[0]?.id || 1;
    }

    const toLocId = Number(to_location_id);
    if (fromLocId === toLocId) {
      return res.status(400).json({ message: 'Source and destination locations must be different' });
    }

    const requireApproval = (await getSetting('wh_transfer_requires_owner_approval', 'false')) === 'true';
    const twoStepReceive = (await getSetting('require_receive_confirmation', 'true')) === 'true';
    const needsApproval = transfer_type === 'warehouse_to_warehouse' && requireApproval && isWarehouseScoped(req.user);

    const prefix = await getSetting('transfer_prefix', 'TRF-2026-');
    const transferNumber = await generateNextCode('transfers', 'transfer_number', prefix);

    await conn.beginTransaction();

    // Validate stock availability upfront
    for (const item of items) {
      const qty = Number(item.sent_qty);
      if (qty <= 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'Quantity must be greater than 0' });
      }
      await ensureStockRow(conn, fromLocId, Number(item.product_id));
      const [stockRows] = await conn.query(
        'SELECT available_qty FROM inventory_stock WHERE location_id = ? AND product_id = ? FOR UPDATE',
        [fromLocId, Number(item.product_id)]
      );
      if (Number(stockRows[0].available_qty) < qty) {
        await conn.rollback();
        return res.status(400).json({ message: `Insufficient available stock at source location for product ID ${item.product_id}` });
      }
    }

    let targetVehUnitId = target_vehicle_unit_id ? Number(target_vehicle_unit_id) : null;
    let targetVehProdId = target_vehicle_product_id ? Number(target_vehicle_product_id) : null;
    let targetVehLabel = '';
    if (targetVehUnitId) {
      const [vuRows] = await conn.query(
        'SELECT vu.id, vu.product_id, vu.chassis_no, p.name AS product_name FROM vehicle_units vu JOIN products p ON vu.product_id = p.id WHERE vu.id = ?',
        [targetVehUnitId]
      );
      if (vuRows.length) {
        targetVehProdId = vuRows[0].product_id;
        targetVehLabel = `${vuRows[0].product_name} (${vuRows[0].chassis_no})`;
      } else {
        targetVehUnitId = null;
      }
    } else if (targetVehProdId) {
      const [vpRows] = await conn.query('SELECT name, sku FROM products WHERE id = ?', [targetVehProdId]);
      if (vpRows.length) {
        targetVehLabel = `${vpRows[0].name} (${vpRows[0].sku})`;
      } else {
        targetVehProdId = null;
      }
    }

    const cfJson = await prepareCustomFields('transfers', custom_fields, null, conn);
    const initialStatus = needsApproval ? 'pending_approval' : (twoStepReceive ? 'in_transit' : 'received');

    const [trRes] = await conn.query(
      `INSERT INTO transfers (transfer_number, transfer_type, from_location_id, to_location_id, status, dispatch_date, expected_arrival_date, received_date, transport_mode, tracking_number, container_or_awb, request_id, target_vehicle_unit_id, target_vehicle_product_id, notes, custom_fields, created_by, received_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transferNumber,
        transfer_type,
        fromLocId,
        toLocId,
        initialStatus,
        dispatch_date || getLocalDateString(),
        expected_arrival_date || null,
        initialStatus === 'received' ? new Date() : null,
        transport_mode || (transfer_type === 'warehouse_to_warehouse' ? 'air' : 'sea'),
        tracking_number || null,
        container_or_awb || null,
        request_id ? Number(request_id) : null,
        targetVehUnitId,
        targetVehProdId,
        notes || null,
        cfJson,
        req.user.id,
        initialStatus === 'received' ? req.user.id : null
      ]
    );
    const transferId = trRes.insertId;

    const [destLocRows] = await conn.query('SELECT type FROM locations WHERE id = ?', [toLocId]);
    const destType = destLocRows[0]?.type;

    for (const item of items) {
      const prodId = Number(item.product_id);
      const qty = Number(item.sent_qty);
      let selectedSerials = Array.isArray(item.serial_numbers) ? item.serial_numbers.filter(Boolean) : [];

      if (!needsApproval) {
        selectedSerials = await dispatchTransferItemStock(conn, {
          transferId,
          transferNumber,
          fromLocId,
          toLocId,
          destType,
          targetStatus: initialStatus,
          prodId,
          qty,
          serialNumbers: selectedSerials,
          userId: req.user.id,
          remarks: targetVehLabel ? `Dispatched for vehicle: ${targetVehLabel}` : `Dispatched to location ${toLocId}`
        });
      }

      await conn.query(
        `INSERT INTO transfer_items (transfer_id, product_id, sent_qty, received_qty, serial_numbers)
         VALUES (?, ?, ?, ?, ?)`,
        [
          transferId,
          prodId,
          qty,
          initialStatus === 'received' ? qty : 0,
          selectedSerials.length ? JSON.stringify(selectedSerials) : null
        ]
      );
    }

    if (request_id) {
      await conn.query("UPDATE stock_requests SET status = 'fulfilled' WHERE id = ?", [Number(request_id)]);
    }

    await conn.commit();
    await recordAudit(req.user, 'TRANSFER_CREATED', 'transfer', transferId, `${transferNumber} (${transfer_type}) -> ${initialStatus}`);
    if (!needsApproval) {
      notifyTransfer(transferId, 'transfer_dispatched', req.user.name);
    } else {
      notifyTransfer(transferId, 'transfer_pending_approval', req.user.name);
    }
    res.status(201).json({ id: transferId, transfer_number: transferNumber, status: initialStatus, message: `Dispatch created (${initialStatus})` });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to create transfer', error: err.message });
  } finally {
    conn.release();
  }
});

/**
 * Edit transfer metadata & custom fields (expected arrival, transport mode, tracking, container ref, notes, custom_fields).
 */
router.put('/:id', authenticate, async (req, res) => {
  try {
    const transferId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM transfers WHERE id = ?', [transferId]);
    if (!rows.length) return res.status(404).json({ message: 'Transfer not found' });
    const tr = rows[0];
    if (isWarehouseScoped(req.user) && Number(tr.from_location_id) !== Number(req.user.location_id)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    if (tr.status === 'cancelled') {
      return res.status(400).json({ message: 'Cancelled shipments cannot be edited.' });
    }

    const { expected_arrival_date, transport_mode, tracking_number, container_or_awb, notes, custom_fields } = req.body;
    const cfJson = custom_fields !== undefined
      ? await prepareCustomFields('transfers', custom_fields, tr.custom_fields)
      : tr.custom_fields;

    await pool.query(
      `UPDATE transfers
       SET expected_arrival_date = ?, transport_mode = ?, tracking_number = ?, container_or_awb = ?, notes = ?, custom_fields = ?
       WHERE id = ?`,
      [
        expected_arrival_date || null,
        transport_mode || tr.transport_mode,
        tracking_number ?? null,
        container_or_awb ?? null,
        notes ?? null,
        cfJson,
        transferId
      ]
    );
    await recordAudit(req.user, 'TRANSFER_UPDATED', 'transfer', transferId, `Updated details for ${tr.transfer_number}`);
    res.json({ message: 'Shipment updated' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update transfer', error: err.message });
  }
});

/**
 * Admin / Global Manager approves a pending_approval WH-to-WH transfer -> moves to approved.
 */
router.patch('/:id/approve', authenticate, requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager'), async (req, res) => {
  try {
    if (isWarehouseScoped(req.user)) {
      return res.status(403).json({ message: 'Only Admin or Global Manager can approve transfers' });
    }
    const transferId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM transfers WHERE id = ?', [transferId]);
    if (!rows.length) {
      return res.status(404).json({ message: 'Transfer not found' });
    }
    const tr = rows[0];
    if (tr.status !== 'pending_approval') {
      return res.status(400).json({ message: 'Transfer is not pending approval' });
    }

    await pool.query("UPDATE transfers SET status = 'approved' WHERE id = ?", [transferId]);
    await recordAudit(req.user, 'TRANSFER_APPROVED', 'transfer', transferId, `${tr.transfer_number} approved (awaiting dispatch)`);
    res.json({ message: 'Transfer approved. Source warehouse can now mark it In-Transit.' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to approve transfer', error: err.message });
  }
});

/**
 * Source warehouse dispatches an approved transfer -> deducts stock and moves to in_transit.
 */
router.patch('/:id/dispatch', authenticate, requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const transferId = Number(req.params.id);
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM transfers WHERE id = ? FOR UPDATE', [transferId]);
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Transfer not found' });
    }
    const tr = rows[0];
    if (tr.status !== 'approved') {
      await conn.rollback();
      return res.status(400).json({ message: 'Only approved transfers can be marked In-Transit' });
    }
    if (isWarehouseScoped(req.user) && Number(tr.from_location_id) !== Number(req.user.location_id)) {
      await conn.rollback();
      return res.status(403).json({ message: 'Only the source warehouse can dispatch this transfer' });
    }

    const [items] = await conn.query('SELECT * FROM transfer_items WHERE transfer_id = ?', [transferId]);
    for (const item of items) {
      await ensureStockRow(conn, tr.from_location_id, item.product_id);
      const [stockRows] = await conn.query(
        'SELECT available_qty FROM inventory_stock WHERE location_id = ? AND product_id = ? FOR UPDATE',
        [tr.from_location_id, item.product_id]
      );
      if (Number(stockRows[0].available_qty) < Number(item.sent_qty)) {
        await conn.rollback();
        return res.status(400).json({ message: 'Insufficient source stock to dispatch transfer' });
      }
    }

    const [destLocRows] = await conn.query('SELECT type FROM locations WHERE id = ?', [tr.to_location_id]);
    const destType = destLocRows[0]?.type;

    for (const item of items) {
      let existingSerials = [];
      if (typeof item.serial_numbers === 'string') {
        try { existingSerials = JSON.parse(item.serial_numbers); } catch { existingSerials = []; }
      } else if (Array.isArray(item.serial_numbers)) {
        existingSerials = item.serial_numbers;
      }

      const selectedSerials = await dispatchTransferItemStock(conn, {
        transferId,
        transferNumber: tr.transfer_number,
        fromLocId: tr.from_location_id,
        toLocId: tr.to_location_id,
        destType,
        targetStatus: 'in_transit',
        prodId: item.product_id,
        qty: Number(item.sent_qty),
        serialNumbers: existingSerials,
        userId: req.user.id,
        remarks: 'Dispatched by source warehouse'
      });

      if (selectedSerials.length && !existingSerials.length) {
        await conn.query(
          'UPDATE transfer_items SET serial_numbers = ? WHERE id = ?',
          [JSON.stringify(selectedSerials), item.id]
        );
      }
    }

    await conn.query("UPDATE transfers SET status = 'in_transit', dispatch_date = ? WHERE id = ?", [getLocalDateString(), transferId]);
    await conn.commit();
    notifyTransfer(transferId, 'transfer_dispatched', req.user.name);
    await recordAudit(req.user, 'TRANSFER_DISPATCHED', 'transfer', transferId, `${tr.transfer_number} -> in_transit`);
    res.json({ message: 'Transfer dispatched and marked In-Transit' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Failed to dispatch transfer', error: err.message });
  } finally {
    conn.release();
  }
});

/**
 * Confirm receipt at destination warehouse / mining area (supports discrepancy/damaged qty).
 */
router.post('/:id/receive', authenticate, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const transferId = Number(req.params.id);
    const { items } = req.body; // optional [{ transfer_item_id, received_qty, damaged_qty }]

    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM transfers WHERE id = ? FOR UPDATE', [transferId]);
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Transfer not found' });
    }
    const tr = rows[0];
    if (isWarehouseScoped(req.user) && tr.to_location_id !== req.user.location_id) {
      await conn.rollback();
      return res.status(403).json({ message: 'You can only confirm shipments arriving at your own warehouse' });
    }
    if (tr.status !== 'in_transit') {
      await conn.rollback();
      return res.status(400).json({ message: `Transfer is ${tr.status}, not in_transit` });
    }

    const [destRows] = await conn.query('SELECT type FROM locations WHERE id = ?', [tr.to_location_id]);
    const destType = destRows[0]?.type;

    const [trItems] = await conn.query('SELECT * FROM transfer_items WHERE transfer_id = ?', [transferId]);
    const itemInputMap = new Map();
    if (Array.isArray(items)) {
      for (const it of items) {
        itemInputMap.set(Number(it.transfer_item_id), it);
      }
    }

    let hasDiscrepancy = false;
    for (const ti of trItems) {
      const override = itemInputMap.get(ti.id);
      const sentQty = Number(ti.sent_qty);
      const recvQty = override ? Number(override.received_qty ?? sentQty) : sentQty;
      const dmgQty = override ? Number(override.damaged_qty ?? 0) : 0;

      if (recvQty + dmgQty !== sentQty) {
        hasDiscrepancy = true;
      }

      await conn.query(
        'UPDATE transfer_items SET received_qty = ?, damaged_qty = ? WHERE id = ?',
        [recvQty, dmgQty, ti.id]
      );

      await ensureStockRow(conn, tr.to_location_id, ti.product_id);
      await conn.query(
        `UPDATE inventory_stock
         SET in_transit_qty = GREATEST(0, in_transit_qty - ?),
             available_qty = available_qty + ?,
             damaged_qty = damaged_qty + ?
         WHERE location_id = ? AND product_id = ?`,
        [sentQty, recvQty, dmgQty, tr.to_location_id, ti.product_id]
      );

      await conn.query(
        `UPDATE vehicle_units SET status = ?
         WHERE last_transfer_id = ? AND product_id = ? AND status = 'in_transit'`,
        [destType === 'mining_area' ? 'deployed_mining' : 'in_stock', transferId, ti.product_id]
      );

      await logStockMovement(conn, {
        locationId: tr.to_location_id,
        productId: ti.product_id,
        movementType: 'transfer_in',
        qtyChange: recvQty,
        referenceType: 'transfer',
        referenceId: transferId,
        referenceCode: tr.transfer_number,
        remarks: dmgQty > 0 ? `Received ${recvQty}, Damaged ${dmgQty}` : `Received from ${tr.transfer_number}`,
        userId: req.user.id
      });
    }

    const finalStatus = hasDiscrepancy ? 'received_with_discrepancy' : 'received';
    await conn.query(
      'UPDATE transfers SET status = ?, received_date = NOW(), received_by = ? WHERE id = ?',
      [finalStatus, req.user.id, transferId]
    );

    await conn.commit();
    await recordAudit(req.user, 'TRANSFER_RECEIVED', 'transfer', transferId, `${tr.transfer_number} -> ${finalStatus}`);
    notifyTransfer(transferId, 'transfer_received', req.user.name);
    res.json({ message: `Shipment marked ${finalStatus}`, status: finalStatus });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Failed to confirm receipt', error: err.message });
  } finally {
    conn.release();
  }
});

/**
 * Cancel an active in_transit or pending_approval shipment (rolls back stock safely).
 */
router.post('/:id/cancel', authenticate, requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh', 'mod:transfers_in_transit'], 'owner', 'india_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const transferId = Number(req.params.id);
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM transfers WHERE id = ? FOR UPDATE', [transferId]);
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Transfer not found' });
    }
    const tr = rows[0];
    if (!['in_transit', 'pending_approval', 'approved', 'draft'].includes(tr.status)) {
      await conn.rollback();
      return res.status(400).json({ message: `Cannot cancel transfer with status ${tr.status}` });
    }

    if (tr.status === 'in_transit') {
      const [items] = await conn.query('SELECT * FROM transfer_items WHERE transfer_id = ?', [transferId]);
      for (const it of items) {
        const qty = Number(it.sent_qty);
        await ensureStockRow(conn, tr.from_location_id, it.product_id);
        await conn.query(
          'UPDATE inventory_stock SET available_qty = available_qty + ? WHERE location_id = ? AND product_id = ?',
          [qty, tr.from_location_id, it.product_id]
        );
        await conn.query(
          'UPDATE inventory_stock SET in_transit_qty = GREATEST(0, in_transit_qty - ?) WHERE location_id = ? AND product_id = ?',
          [qty, tr.to_location_id, it.product_id]
        );
        await conn.query(
          `UPDATE vehicle_units SET status = 'in_stock', current_location_id = ?
           WHERE last_transfer_id = ? AND product_id = ? AND status = 'in_transit'`,
          [tr.from_location_id, transferId, it.product_id]
        );
        await logStockMovement(conn, {
          locationId: tr.from_location_id,
          productId: it.product_id,
          movementType: 'adjustment',
          qtyChange: qty,
          referenceType: 'transfer_cancel',
          referenceId: transferId,
          referenceCode: tr.transfer_number,
          remarks: `Cancelled ${tr.transfer_number} — stock restored`,
          userId: req.user.id
        });
      }
    }

    await conn.query("UPDATE transfers SET status = 'cancelled' WHERE id = ?", [transferId]);
    await conn.commit();
    await recordAudit(req.user, 'TRANSFER_CANCELLED', 'transfer', transferId, `${tr.transfer_number} cancelled`);
    notifyTransfer(transferId, 'transfer_cancelled', req.user.name);
    res.json({ message: 'Shipment cancelled and stock restored' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Failed to cancel transfer', error: err.message });
  } finally {
    conn.release();
  }
});

router.delete('/:id', authenticate, requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT status, transfer_number FROM transfers WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Transfer not found' });
    if (!['draft', 'cancelled', 'pending_approval', 'approved'].includes(rows[0].status)) {
      return res.status(400).json({ message: 'Cancel in-transit shipments first before deleting.' });
    }
    await pool.query('DELETE FROM transfers WHERE id = ?', [id]);
    await recordAudit(req.user, 'TRANSFER_DELETED', 'transfer', id, `Deleted ${rows[0].transfer_number}`);
    res.json({ message: 'Transfer record deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete transfer', error: err.message });
  }
});

module.exports = router;
