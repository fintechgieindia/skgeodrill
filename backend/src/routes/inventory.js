const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRoles, requirePermission, isWarehouseScoped } = require('../middleware/auth');
const { ensureStockRow, logStockMovement, generateNextVehicleUnits } = require('../utils/helpers');
const { recordAudit } = require('../middleware/audit');
const { notifyStockAdjusted } = require('../utils/mailer');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

// GET live stock across locations (scoped for warehouse_manager)
router.get('/stock', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, category, vehicle_model, search, sku, product_name, low_stock_only, no_stock_only } = req.query;
    const targetLocId = scopedLocId || (location_id ? Number(location_id) : null);

    const params = [];
    let where = 'WHERE l.is_active = 1 AND p.is_active = 1';

    if (targetLocId) {
      where += ' AND l.id = ?';
      params.push(targetLocId);
    }

    if (category) {
      where += ' AND p.category = ?';
      params.push(category);
    }
    if (vehicle_model) {
      where += ' AND (p.vehicle_model LIKE ? OR p.compatible_models LIKE ?)';
      params.push(`%${vehicle_model}%`, `%${vehicle_model}%`);
    }
    if (sku) {
      where += ' AND p.sku LIKE ?';
      params.push(`%${sku}%`);
    }
    if (product_name) {
      where += ' AND p.name LIKE ?';
      params.push(`%${product_name}%`);
    }
    if (search) {
      where += ' AND (p.name LIKE ? OR p.sku LIKE ? OR l.name LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    let rows;
    if (no_stock_only === 'true') {
      const noStockWhere = `${where} AND COALESCE(s.available_qty, 0) <= 0` +
        (!targetLocId
          ? " AND (s.id IS NOT NULL OR l.id = (SELECT id FROM locations WHERE is_active = 1 ORDER BY FIELD(type, 'india_hub', 'warehouse', 'mining_area'), id LIMIT 1))"
          : '');

      const [zeroRows] = await pool.query(`
        SELECT
          s.id, l.id AS location_id, p.id AS product_id,
          COALESCE(s.available_qty, 0) AS available_qty,
          COALESCE(s.in_transit_qty, 0) AS in_transit_qty,
          COALESCE(s.reserved_qty, 0) AS reserved_qty,
          COALESCE(s.damaged_qty, 0) AS damaged_qty,
          COALESCE(s.min_stock_level, p.default_min_stock) AS min_stock_level,
          s.custom_fields,
          s.updated_at,
          l.code AS location_code, l.name AS location_name, l.type AS location_type, l.country,
          p.sku, p.name AS product_name, p.category, p.vehicle_model, p.compatible_models, p.unit, p.unit_cost, p.requires_serial
        FROM products p
        CROSS JOIN locations l
        LEFT JOIN inventory_stock s ON s.location_id = l.id AND s.product_id = p.id
        ${noStockWhere}
        ORDER BY FIELD(l.type, 'india_hub', 'warehouse', 'mining_area'), l.id, p.category, p.name
      `, params);
      rows = zeroRows;
    } else {
      const [stockRows] = await pool.query(`
        SELECT
          s.id, s.location_id, s.product_id,
          s.available_qty, s.in_transit_qty, s.reserved_qty, s.damaged_qty,
          COALESCE(s.min_stock_level, p.default_min_stock) AS min_stock_level,
          s.custom_fields,
          s.updated_at,
          l.code AS location_code, l.name AS location_name, l.type AS location_type, l.country,
          p.sku, p.name AS product_name, p.category, p.vehicle_model, p.compatible_models, p.unit, p.unit_cost, p.requires_serial
        FROM inventory_stock s
        JOIN locations l ON s.location_id = l.id
        JOIN products p ON s.product_id = p.id
        ${where}
        ORDER BY FIELD(l.type, 'india_hub', 'warehouse', 'mining_area'), l.id, p.category, p.name
      `, params);
      rows = stockRows;
    }

    const filtered = low_stock_only === 'true'
      ? rows.filter((r) => Number(r.available_qty) < Number(r.min_stock_level))
      : rows;

    res.json({ stock: attachCustomFields(filtered) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load stock', error: err.message });
  }
});

// POST manual stock adjustment / min stock update
router.post('/adjust', authenticate, requirePermission('mod:inventory', 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { location_id, product_id, qty_delta, min_stock_level, remarks, serial_numbers, custom_fields } = req.body;
    const targetLocId = isWarehouseScoped(req.user) ? req.user.location_id : Number(location_id);

    if (!targetLocId || !product_id) {
      return res.status(400).json({ message: 'Location and product are required' });
    }

    await conn.beginTransaction();
    await ensureStockRow(conn, targetLocId, Number(product_id));
    const [existingStock] = await conn.query(
      'SELECT custom_fields FROM inventory_stock WHERE location_id = ? AND product_id = ?',
      [targetLocId, Number(product_id)]
    );
    const cfJson = custom_fields !== undefined
      ? await prepareCustomFields('inventory_stock', custom_fields, existingStock[0]?.custom_fields, conn)
      : existingStock[0]?.custom_fields;

    if (qty_delta !== undefined && Number(qty_delta) !== 0) {
      const delta = Number(qty_delta);
      const [curr] = await conn.query(
        'SELECT available_qty FROM inventory_stock WHERE location_id = ? AND product_id = ? FOR UPDATE',
        [targetLocId, Number(product_id)]
      );
      const newQty = Number(curr[0].available_qty) + delta;
      if (newQty < 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'Available stock cannot go below 0' });
      }
      await conn.query(
        'UPDATE inventory_stock SET available_qty = ? WHERE location_id = ? AND product_id = ?',
        [newQty, targetLocId, Number(product_id)]
      );

      if (delta > 0) {
        const [prodRows] = await conn.query('SELECT sku, requires_serial FROM products WHERE id = ?', [Number(product_id)]);
        const [locRows] = await conn.query('SELECT type FROM locations WHERE id = ?', [targetLocId]);
        if (prodRows[0]?.requires_serial) {
          const serials = Array.isArray(serial_numbers) ? serial_numbers.filter(Boolean) : [];
          const unitStatus = locRows[0]?.type === 'mining_area' ? 'deployed_mining' : 'in_stock';
          const generatedUnits = await generateNextVehicleUnits(conn, Number(product_id), prodRows[0].sku, delta, serials);
          for (const unit of generatedUnits) {
            await conn.query(
              `INSERT INTO vehicle_units (product_id, chassis_no, serial_no, current_location_id, status)
               VALUES (?, ?, ?, ?, ?)`,
              [Number(product_id), unit.chassisNo, unit.serialNo, targetLocId, unitStatus]
            );
          }
        }
      } else if (delta < 0) {
        const [prodRows] = await conn.query('SELECT requires_serial FROM products WHERE id = ?', [Number(product_id)]);
        if (prodRows[0]?.requires_serial) {
          const removeCount = Math.abs(delta);
          const [toRemove] = await conn.query(
            `SELECT id FROM vehicle_units
             WHERE product_id = ? AND current_location_id = ? AND status IN ('in_stock', 'deployed_mining')
             ORDER BY (chassis_no LIKE '%-OPEN-%') DESC, id DESC
             LIMIT ?`,
            [Number(product_id), targetLocId, removeCount]
          );
          if (toRemove.length) {
            await conn.query('DELETE FROM vehicle_units WHERE id IN (?)', [toRemove.map((r) => r.id)]);
          }
        }
      }
      await logStockMovement(conn, {
        locationId: targetLocId,
        productId: Number(product_id),
        movementType: 'adjustment',
        qtyChange: delta,
        referenceType: 'manual_adjustment',
        referenceId: null,
        referenceCode: 'ADJ',
        remarks: remarks || 'Manual stock adjustment',
        userId: req.user.id
      });
    }

    if (min_stock_level !== undefined && min_stock_level !== null && min_stock_level !== '') {
      await conn.query(
        'UPDATE inventory_stock SET min_stock_level = ? WHERE location_id = ? AND product_id = ?',
        [Number(min_stock_level), targetLocId, Number(product_id)]
      );
    }

    if (custom_fields !== undefined) {
      await conn.query(
        'UPDATE inventory_stock SET custom_fields = ? WHERE location_id = ? AND product_id = ?',
        [cfJson, targetLocId, Number(product_id)]
      );
    }

    await conn.commit();
    await recordAudit(req.user, 'STOCK_ADJUSTED', 'inventory_stock', Number(product_id), `Location ${targetLocId}, delta ${qty_delta || 0}`);
    if (qty_delta !== undefined && Number(qty_delta) !== 0) {
      notifyStockAdjusted({
        locationId: targetLocId,
        productId: Number(product_id),
        qtyDelta: Number(qty_delta),
        remarks,
        actorName: req.user.name
      });
    }
    res.json({ message: 'Stock updated successfully' });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'Duplicate chassis / serial number. Each vehicle must have a unique chassis number.' });
    }
    res.status(500).json({ message: 'Failed to adjust stock', error: err.message });
  } finally {
    conn.release();
  }
});

// GET serialized vehicle units (Chassis / Engine tracker)
router.get('/vehicles', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, product_id, status, search } = req.query;

    const params = [];
    let where = 'WHERE 1=1';

    if (scopedLocId) {
      where += ' AND vu.current_location_id = ?';
      params.push(scopedLocId);
    } else if (location_id) {
      where += ' AND vu.current_location_id = ?';
      params.push(Number(location_id));
    }

    if (product_id) {
      where += ' AND vu.product_id = ?';
      params.push(Number(product_id));
    }
    if (status) {
      where += ' AND vu.status = ?';
      params.push(status);
    }
    if (search) {
      where += ' AND (vu.chassis_no LIKE ? OR vu.engine_no LIKE ? OR vu.serial_no LIKE ? OR p.name LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const [rows] = await pool.query(`
      SELECT vu.*, p.sku, p.name AS product_name, p.vehicle_model,
             l.code AS location_code, l.name AS location_name, l.type AS location_type
      FROM vehicle_units vu
      JOIN products p ON vu.product_id = p.id
      JOIN locations l ON vu.current_location_id = l.id
      ${where}
      ORDER BY vu.updated_at DESC
    `, params);

    res.json({ vehicles: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load vehicles', error: err.message });
  }
});

// POST register a new vehicle unit manually
router.post('/vehicles', authenticate, requirePermission('mod:inventory', 'owner', 'india_manager'), async (req, res) => {
  try {
    if (isWarehouseScoped(req.user)) {
      return res.status(403).json({ message: 'Use Live Stock → + Add Opening Stock to register vehicles at your location' });
    }
    const { product_id, chassis_no, engine_no, serial_no, current_location_id, status, notes, custom_fields } = req.body;
    if (!product_id || !chassis_no || !current_location_id) {
      return res.status(400).json({ message: 'Product, chassis number, and location are required' });
    }
    const cfJson = await prepareCustomFields('vehicle_units', custom_fields);
    const [result] = await pool.query(
      `INSERT INTO vehicle_units (product_id, chassis_no, engine_no, serial_no, current_location_id, status, notes, custom_fields)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [Number(product_id), chassis_no.trim(), engine_no || null, serial_no || null, Number(current_location_id), status || 'in_stock', notes || null, cfJson]
    );
    await recordAudit(req.user, 'VEHICLE_UNIT_CREATED', 'vehicle_unit', result.insertId, `Chassis ${chassis_no}`);
    res.status(201).json({ id: result.insertId, message: 'Vehicle unit registered' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Chassis number "${req.body.chassis_no}" already exists.` });
    }
    res.status(500).json({ message: 'Failed to create vehicle unit', error: err.message });
  }
});

// PATCH update vehicle unit chassis / engine / serial / status / notes
router.patch('/vehicles/:id', authenticate, requirePermission('mod:inventory', 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { chassis_no, status, notes, engine_no, serial_no, custom_fields } = req.body;
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    if (chassis_no !== undefined && !String(chassis_no).trim()) {
      return res.status(400).json({ message: 'Chassis number cannot be empty' });
    }

    let cfClause = '';
    const extraParams = [];
    if (custom_fields !== undefined) {
      const [existing] = await pool.query('SELECT custom_fields FROM vehicle_units WHERE id = ?', [id]);
      const cfJson = await prepareCustomFields('vehicle_units', custom_fields, existing[0]?.custom_fields);
      cfClause = ', custom_fields = ?';
      extraParams.push(cfJson);
    }

    const [result] = await pool.query(
      `UPDATE vehicle_units
       SET chassis_no = COALESCE(?, chassis_no),
           status = COALESCE(?, status),
           notes = COALESCE(?, notes),
           engine_no = COALESCE(?, engine_no),
           serial_no = COALESCE(?, serial_no)${cfClause}
       WHERE id = ?${scopedLocId ? ' AND current_location_id = ?' : ''}`,
      [
        chassis_no !== undefined ? String(chassis_no).trim() : null,
        status || null,
        notes !== undefined ? (notes || null) : null,
        engine_no !== undefined ? (engine_no || null) : null,
        serial_no !== undefined ? (serial_no || null) : null,
        ...extraParams,
        id,
        ...(scopedLocId ? [scopedLocId] : [])
      ]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Vehicle unit not found or outside your assigned location' });
    }
    await recordAudit(req.user, 'VEHICLE_UNIT_UPDATED', 'vehicle_unit', id, chassis_no ? `Chassis -> ${chassis_no}` : `Updated unit ${id}`);
    res.json({ message: 'Vehicle unit updated' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Chassis number "${req.body.chassis_no}" already exists.` });
    }
    res.status(500).json({ message: 'Failed to update vehicle unit', error: err.message });
  }
});

router.delete('/vehicles/:id', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM vehicle_units WHERE id = ?', [id]);
    await recordAudit(req.user, 'VEHICLE_UNIT_DELETED', 'vehicle_unit', id, `Deleted vehicle unit ${id}`);
    res.json({ message: 'Vehicle unit deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete vehicle unit', error: err.message });
  }
});

// GET stock movement ledger
router.get('/ledger', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, product_id, movement_type } = req.query;

    const params = [];
    let where = 'WHERE 1=1';
    if (scopedLocId) {
      where += ' AND sl.location_id = ?';
      params.push(scopedLocId);
    } else if (location_id) {
      where += ' AND sl.location_id = ?';
      params.push(Number(location_id));
    }
    if (product_id) {
      where += ' AND sl.product_id = ?';
      params.push(Number(product_id));
    }
    if (movement_type) {
      where += ' AND sl.movement_type = ?';
      params.push(movement_type);
    }

    const [rows] = await pool.query(`
      SELECT sl.*, l.name AS location_name, p.sku, p.name AS product_name, u.name AS created_by_name,
             COALESCE(fl.name, sup.name) AS source_name,
             COALESCE(tl.name, pol.name, l.name) AS destination_name
      FROM stock_ledger sl
      JOIN locations l ON sl.location_id = l.id
      JOIN products p ON sl.product_id = p.id
      LEFT JOIN users u ON sl.created_by = u.id
      LEFT JOIN transfers t ON sl.reference_type IN ('transfer', 'transfer_cancel') AND sl.reference_id = t.id
      LEFT JOIN locations fl ON t.from_location_id = fl.id
      LEFT JOIN locations tl ON t.to_location_id = tl.id
      LEFT JOIN purchase_orders po ON sl.reference_type = 'purchase_order' AND sl.reference_id = po.id
      LEFT JOIN suppliers sup ON po.supplier_id = sup.id
      LEFT JOIN locations pol ON po.destination_location_id = pol.id
      ${where}
      ORDER BY sl.created_at DESC
      LIMIT 200
    `, params);

    res.json({ ledger: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load stock ledger', error: err.message });
  }
});

module.exports = router;
