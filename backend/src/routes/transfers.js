const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission, isWarehouseScoped } = require('../middleware/auth');
const { generateNextCode, getSetting, ensureStockRow, logStockMovement } = require('../utils/helpers');
const { recordAudit } = require('../middleware/audit');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { transfer_type, status, location_id } = req.query;

    const params = [];
    let where = 'WHERE 1=1';

    if (scopedLocId) {
      where += ' AND (t.from_location_id = ? OR t.to_location_id = ?)';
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
             COALESCE((SELECT SUM(e.amount_inr) FROM expenses e WHERE e.transfer_id = t.id), 0) AS total_expense_inr
      FROM transfers t
      JOIN locations fl ON t.from_location_id = fl.id
      JOIN locations tl ON t.to_location_id = tl.id
      LEFT JOIN users cu ON t.created_by = cu.id
      LEFT JOIN users ru ON t.received_by = ru.id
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

    res.json({ transfers });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load transfers', error: err.message });
  }
});

/**
 * Create Export / Mining Dispatch / Warehouse-to-Warehouse Transfer.
 */
router.post('/', authenticate, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      transfer_type, from_location_id, to_location_id,
      dispatch_date, expected_arrival_date, transport_mode,
      tracking_number, container_or_awb, request_id, notes, items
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

    const initialStatus = needsApproval ? 'pending_approval' : (twoStepReceive ? 'in_transit' : 'received');

    const [trRes] = await conn.query(
      `INSERT INTO transfers (transfer_number, transfer_type, from_location_id, to_location_id, status, dispatch_date, expected_arrival_date, received_date, transport_mode, tracking_number, container_or_awb, request_id, notes, created_by, received_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transferNumber,
        transfer_type,
        fromLocId,
        toLocId,
        initialStatus,
        dispatch_date || new Date().toISOString().slice(0, 10),
        expected_arrival_date || null,
        initialStatus === 'received' ? new Date() : null,
        transport_mode || (transfer_type === 'warehouse_to_warehouse' ? 'air' : 'sea'),
        tracking_number || null,
        container_or_awb || null,
        request_id ? Number(request_id) : null,
        notes || null,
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
        // Pick available vehicle_units if product requires serial
        const [prodRows] = await conn.query('SELECT requires_serial FROM products WHERE id = ?', [prodId]);
        if (prodRows[0]?.requires_serial) {
          if (selectedSerials.length) {
            await conn.query(
              `UPDATE vehicle_units SET status = ?, current_location_id = ?, last_transfer_id = ?
               WHERE product_id = ? AND chassis_no IN (?) AND current_location_id = ?`,
              [
                initialStatus === 'in_transit' ? 'in_transit' : (destType === 'mining_area' ? 'deployed_mining' : 'in_stock'),
                toLocId,
                transferId,
                prodId,
                selectedSerials,
                fromLocId
              ]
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
              const unitIds = autoUnits.map((u) => u.id);
              await conn.query(
                `UPDATE vehicle_units SET status = ?, current_location_id = ?, last_transfer_id = ?
                 WHERE id IN (?)`,
                [
                  initialStatus === 'in_transit' ? 'in_transit' : (destType === 'mining_area' ? 'deployed_mining' : 'in_stock'),
                  toLocId,
                  transferId,
                  unitIds
                ]
              );
            }
          }
        }

        // Deduct from source available_qty
        await conn.query(
          'UPDATE inventory_stock SET available_qty = available_qty - ? WHERE location_id = ? AND product_id = ?',
          [qty, fromLocId, prodId]
        );
        await ensureStockRow(conn, toLocId, prodId);

        if (initialStatus === 'in_transit') {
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
          remarks: `Dispatched to location ${toLocId}`,
          userId: req.user.id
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
    res.status(201).json({ id: transferId, transfer_number: transferNumber, status: initialStatus, message: `Dispatch created (${initialStatus})` });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Failed to create transfer', error: err.message });
  } finally {
    conn.release();
  }
});

/**
 * Owner approves a pending_approval WH-to-WH transfer -> moves to in_transit.
 */
router.patch('/:id/approve', authenticate, requirePermission(['mod:transfers_exports', 'mod:transfers_mining', 'mod:transfers_wh'], 'owner', 'india_manager'), async (req, res) => {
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
    if (tr.status !== 'pending_approval') {
      await conn.rollback();
      return res.status(400).json({ message: 'Transfer is not pending approval' });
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
        return res.status(400).json({ message: 'Insufficient source stock to approve transfer' });
      }
      await conn.query(
        'UPDATE inventory_stock SET available_qty = available_qty - ? WHERE location_id = ? AND product_id = ?',
        [item.sent_qty, tr.from_location_id, item.product_id]
      );
      await ensureStockRow(conn, tr.to_location_id, item.product_id);
      await conn.query(
        'UPDATE inventory_stock SET in_transit_qty = in_transit_qty + ? WHERE location_id = ? AND product_id = ?',
        [item.sent_qty, tr.to_location_id, item.product_id]
      );
      await logStockMovement(conn, {
        locationId: tr.from_location_id,
        productId: item.product_id,
        movementType: 'transfer_out',
        qtyChange: -Number(item.sent_qty),
        referenceType: 'transfer',
        referenceId: transferId,
        referenceCode: tr.transfer_number,
        remarks: 'Approved & dispatched',
        userId: req.user.id
      });
    }

    await conn.query("UPDATE transfers SET status = 'in_transit' WHERE id = ?", [transferId]);
    await conn.commit();
    await recordAudit(req.user, 'TRANSFER_APPROVED', 'transfer', transferId, `${tr.transfer_number} approved -> in_transit`);
    res.json({ message: 'Transfer approved and marked in-transit' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Failed to approve transfer', error: err.message });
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
    if (!['in_transit', 'pending_approval', 'draft'].includes(tr.status)) {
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
    if (!['draft', 'cancelled', 'pending_approval'].includes(rows[0].status)) {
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
