const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission, isWarehouseScoped } = require('../middleware/auth');

const router = express.Router();

router.get('/stock', authenticate, async (req, res) => {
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
             (s.available_qty * p.unit_cost) AS stock_value_inr
      FROM inventory_stock s
      JOIN locations l ON s.location_id = l.id
      JOIN products p ON s.product_id = p.id
      ${where}
      ORDER BY l.id, p.category, p.name
    `, params);

    res.json({ rows });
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
             (SELECT ROUND(COALESCE(SUM((ordered_qty - received_qty) * unit_cost * (1 + COALESCE(gst_percent, 0) / 100)), 0), 2) FROM po_items WHERE po_id = po.id) AS pending_amount
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN locations l ON po.destination_location_id = l.id
      ${where}
      ORDER BY po.created_at DESC
    `, params);

    res.json({ rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate procurement report', error: err.message });
  }
});

router.get('/expenses', authenticate, async (req, res) => {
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
             e.vendor_or_payee, e.invoice_ref
      FROM expenses e
      JOIN expense_categories ec ON e.category_id = ec.id
      JOIN locations l ON e.location_id = l.id
      LEFT JOIN purchase_orders po ON e.po_id = po.id
      LEFT JOIN transfers t ON e.transfer_id = t.id
      ${where}
      ORDER BY e.expense_date DESC
    `, params);

    res.json({ rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate expense report', error: err.message });
  }
});

module.exports = router;
