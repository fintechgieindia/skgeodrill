const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission, isWarehouseScoped } = require('../middleware/auth');
const { getExportCustomFieldDefs, parseCustomFieldsJson, formatCustomFieldForReport } = require('../utils/customFields');

const router = express.Router();

function withReportCustomFields(baseRow, defs, rawCustomFields) {
  if (!defs.length) return baseRow;
  const parsed = parseCustomFieldsJson(rawCustomFields);
  const out = { ...baseRow };
  for (const def of defs) {
    const colKey = Object.prototype.hasOwnProperty.call(out, def.field_key)
      ? `cf_${def.field_key}`
      : def.field_key;
    out[colKey] = formatCustomFieldForReport(def, parsed);
  }
  return out;
}

router.get('/stock', authenticate, requirePermission('mod:reports_stock', 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, category } = req.query;
    const params = [];
    let where = 'WHERE l.is_active = 1 AND p.is_active = 1';
    if (scopedLocId) {
      where += ' AND l.id = ?';
      params.push(scopedLocId);
    } else if (location_id) {
      where += ' AND l.id = ?';
      params.push(Number(location_id));
    }
    if (category) {
      where += ' AND p.category = ?';
      params.push(category);
    }

    const [rows] = await pool.query(`
      SELECT l.code AS location_code, l.name AS location_name, l.type AS location_type,
             p.sku, p.name AS product_name, p.category, p.vehicle_model, p.unit, p.unit_cost,
             s.available_qty, s.in_transit_qty, s.damaged_qty,
             COALESCE(s.min_stock_level, p.default_min_stock) AS min_stock_level,
             (s.available_qty * p.unit_cost) AS stock_value_inr,
             p.custom_fields AS _product_custom_fields,
             s.custom_fields AS _stock_custom_fields
      FROM inventory_stock s
      JOIN locations l ON s.location_id = l.id
      JOIN products p ON s.product_id = p.id
      ${where}
      ORDER BY l.id, p.category, p.name
    `, params);

    const [prodDefs, stockDefs] = await Promise.all([
      getExportCustomFieldDefs('products'),
      getExportCustomFieldDefs('inventory_stock')
    ]);
    const formatted = rows.map(({ _product_custom_fields, _stock_custom_fields, ...base }) => {
      let row = withReportCustomFields(base, prodDefs, _product_custom_fields);
      row = withReportCustomFields(row, stockDefs, _stock_custom_fields);
      return row;
    });

    res.json({ rows: formatted });
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate stock report', error: err.message });
  }
});

router.get('/procurement', authenticate, requirePermission('mod:reports_procurement', 'owner', 'india_manager'), async (req, res) => {
  try {
    const { status, start_date, end_date } = req.query;
    const params = [];
    let where = 'WHERE 1=1';
    if (status) {
      where += ' AND po.status = ?';
      params.push(status);
    }
    if (start_date) {
      where += ' AND po.order_date >= ?';
      params.push(start_date);
    }
    if (end_date) {
      where += ' AND po.order_date <= ?';
      params.push(end_date);
    }

    const [rows] = await pool.query(`
      SELECT po.po_number, po.status, s.name AS supplier_name, l.name AS destination_name,
             DATE_FORMAT(po.order_date, '%Y-%m-%d') AS order_date,
             DATE_FORMAT(po.expected_date, '%Y-%m-%d') AS expected_date,
             DATE_FORMAT(po.received_date, '%Y-%m-%d %h:%i %p') AS received_date,
             (SELECT COALESCE(SUM(ordered_qty), 0) FROM po_items WHERE po_id = po.id) AS ordered_qty,
             (SELECT COALESCE(SUM(received_qty), 0) FROM po_items WHERE po_id = po.id) AS received_qty,
             (SELECT COALESCE(SUM(ordered_qty - received_qty), 0) FROM po_items WHERE po_id = po.id) AS pending_qty,
             po.currency,
             COALESCE(NULLIF(po.subtotal_amount, 0), po.total_amount) AS subtotal_amount,
             po.gst_percent,
             po.gst_amount,
             po.total_amount,
             (SELECT ROUND(COALESCE(SUM(received_qty * unit_cost * (1 + COALESCE(gst_percent, 0) / 100)), 0), 2) FROM po_items WHERE po_id = po.id) AS received_amount,
             (SELECT ROUND(COALESCE(SUM((ordered_qty - received_qty) * unit_cost * (1 + COALESCE(gst_percent, 0) / 100)), 0), 2) FROM po_items WHERE po_id = po.id) AS pending_amount,
             po.custom_fields AS _custom_fields
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN locations l ON po.destination_location_id = l.id
      ${where}
      ORDER BY po.created_at DESC
    `, params);

    const poDefs = await getExportCustomFieldDefs('purchase_orders');
    const formatted = rows.map(({ _custom_fields, ...base }) => withReportCustomFields(base, poDefs, _custom_fields));

    res.json({ rows: formatted });
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate procurement report', error: err.message });
  }
});

router.get('/expenses', authenticate, requirePermission('mod:reports_expenses', 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, scope, start_date, end_date } = req.query;
    const params = [];
    let where = 'WHERE 1=1';

    if (scopedLocId) {
      where += ' AND e.location_id = ?';
      params.push(scopedLocId);
    } else if (location_id) {
      where += ' AND e.location_id = ?';
      params.push(Number(location_id));
    }
    if (scope) {
      where += ' AND ec.expense_scope = ?';
      params.push(scope);
    }
    if (start_date) {
      where += ' AND e.expense_date >= ?';
      params.push(start_date);
    }
    if (end_date) {
      where += ' AND e.expense_date <= ?';
      params.push(end_date);
    }

    const [rows] = await pool.query(`
      SELECT e.expense_number, e.expense_date, ec.name AS category_name, ec.expense_scope,
             l.name AS location_name, po.po_number, t.transfer_number,
             e.amount, e.currency, e.exchange_rate_to_inr, e.amount_inr,
             e.vendor_or_payee, e.invoice_ref,
             e.custom_fields AS _custom_fields
      FROM expenses e
      JOIN expense_categories ec ON e.category_id = ec.id
      JOIN locations l ON e.location_id = l.id
      LEFT JOIN purchase_orders po ON e.po_id = po.id
      LEFT JOIN transfers t ON e.transfer_id = t.id
      ${where}
      ORDER BY e.expense_date DESC
    `, params);

    const expDefs = await getExportCustomFieldDefs('expenses');
    const formatted = rows.map(({ _custom_fields, ...base }) => withReportCustomFields(base, expDefs, _custom_fields));

    res.json({ rows: formatted });
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate expense report', error: err.message });
  }
});

router.get('/transfers', authenticate, requirePermission(['mod:reports_transfers', 'mod:reports_stock'], 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, transfer_type, status, start_date, end_date } = req.query;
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
    if (start_date) {
      where += ' AND t.dispatch_date >= ?';
      params.push(start_date);
    }
    if (end_date) {
      where += ' AND t.dispatch_date <= ?';
      params.push(end_date);
    }

    const [rows] = await pool.query(`
      SELECT t.id AS _transfer_id,
             t.transfer_number,
             t.transfer_type,
             t.status,
             fl.name AS from_location,
             tl.name AS to_location,
             COALESCE(
               CONCAT(tvp.name, CASE WHEN vu.chassis_no IS NOT NULL THEN CONCAT(' (', vu.chassis_no, ')') ELSE '' END),
               '-'
             ) AS target_vehicle,
             t.transport_mode,
             DATE_FORMAT(t.dispatch_date, '%Y-%m-%d') AS dispatch_date,
             DATE_FORMAT(t.expected_arrival_date, '%Y-%m-%d') AS expected_eta,
             DATE_FORMAT(t.received_date, '%Y-%m-%d %h:%i %p') AS received_date,
             COALESCE((SELECT SUM(e.amount_inr) FROM expenses e WHERE e.transfer_id = t.id), 0) AS logistics_expense_inr,
             t.tracking_number,
             t.custom_fields AS _custom_fields
      FROM transfers t
      JOIN locations fl ON t.from_location_id = fl.id
      JOIN locations tl ON t.to_location_id = tl.id
      LEFT JOIN vehicle_units vu ON t.target_vehicle_unit_id = vu.id
      LEFT JOIN products tvp ON COALESCE(vu.product_id, t.target_vehicle_product_id) = tvp.id
      ${where}
      ORDER BY t.created_at DESC
    `, params);

    const itemsByTransfer = {};
    if (rows.length) {
      const transferIds = rows.map((r) => r._transfer_id);
      const [itemRows] = await pool.query(`
        SELECT ti.transfer_id, p.name AS product_name, p.unit, ti.sent_qty, ti.received_qty, ti.damaged_qty, ti.serial_numbers
        FROM transfer_items ti
        JOIN products p ON ti.product_id = p.id
        WHERE ti.transfer_id IN (?)
        ORDER BY ti.id ASC
      `, [transferIds]);

      for (const it of itemRows) {
        if (!itemsByTransfer[it.transfer_id]) itemsByTransfer[it.transfer_id] = [];
        let serials = it.serial_numbers;
        if (typeof serials === 'string') {
          try { serials = JSON.parse(serials); } catch { serials = []; }
        }
        itemsByTransfer[it.transfer_id].push({
          ...it,
          serials: Array.isArray(serials) ? serials.filter(Boolean) : []
        });
      }
    }

    const trDefs = await getExportCustomFieldDefs('transfers');
    const formattedRows = rows.map((r) => {
      const items = itemsByTransfer[r._transfer_id] || [];
      const itemsSummary = items.length
        ? items.map((it) => `${it.product_name} (${it.sent_qty} ${it.unit})`).join(', ')
        : '-';
      const allChassis = items.flatMap((it) => it.serials);
      const sentQty = items.reduce((s, it) => s + Number(it.sent_qty || 0), 0);
      const receivedQty = items.reduce((s, it) => s + Number(it.received_qty || 0), 0);
      const damagedQty = items.reduce((s, it) => s + Number(it.damaged_qty || 0), 0);

      const base = {
        transfer_number: r.transfer_number,
        transfer_type: r.transfer_type,
        status: r.status,
        from_location: r.from_location,
        to_location: r.to_location,
        target_vehicle: r.target_vehicle,
        chassis_numbers: allChassis.length ? allChassis.join(', ') : '-',
        transport_mode: r.transport_mode,
        dispatch_date: r.dispatch_date,
        expected_eta: r.expected_eta,
        received_date: r.received_date,
        items_summary: itemsSummary,
        sent_qty: sentQty,
        received_qty: receivedQty,
        damaged_qty: damagedQty,
        logistics_expense_inr: r.logistics_expense_inr,
        tracking_number: r.tracking_number
      };
      return withReportCustomFields(base, trDefs, r._custom_fields);
    });

    res.json({ rows: formattedRows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate transfer report', error: err.message });
  }
});

module.exports = router;
