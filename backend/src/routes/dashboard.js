const express = require('express');
const pool = require('../config/db');
const { authenticate, isWarehouseScoped } = require('../middleware/auth');

const router = express.Router();

/**
 * Shared helper to compute Reorder Alerts ("What Needs to Buy").
 */
async function getReorderAlertsData({ locationId, category, vehicleModel, scopedLocationId }) {
  const params = [];
  let whereClause = 'WHERE p.is_active = 1 AND l.is_active = 1 AND l.type IN (\'india_hub\', \'warehouse\')';

  if (scopedLocationId) {
    whereClause += ' AND l.id = ?';
    params.push(scopedLocationId);
  } else if (locationId) {
    whereClause += ' AND l.id = ?';
    params.push(Number(locationId));
  }
  if (category) {
    whereClause += ' AND p.category = ?';
    params.push(category);
  }
  if (vehicleModel) {
    whereClause += ' AND (p.vehicle_model LIKE ? OR p.compatible_models LIKE ?)';
    params.push(`%${vehicleModel}%`, `%${vehicleModel}%`);
  }

  const [rows] = await pool.query(`
    SELECT
      l.id AS location_id,
      l.code AS location_code,
      l.name AS location_name,
      l.type AS location_type,
      p.id AS product_id,
      p.sku,
      p.name AS product_name,
      p.category,
      p.vehicle_model,
      p.unit,
      p.unit_cost,
      CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END AS has_stock_row,
      COALESCE(s.available_qty, 0) AS available_qty,
      COALESCE(s.in_transit_qty, 0) AS in_transit_qty,
      COALESCE(s.min_stock_level, p.default_min_stock) AS min_stock_level,
      COALESCE((
        SELECT SUM(poi.ordered_qty - poi.received_qty)
        FROM po_items poi
        JOIN purchase_orders po ON poi.po_id = po.id
        WHERE poi.product_id = p.id
          AND po.destination_location_id = l.id
          AND po.status IN ('ordered', 'in_transit', 'partially_received')
      ), 0) AS on_order_qty,
      COALESCE((
        SELECT SUM(sri.requested_qty)
        FROM stock_request_items sri
        JOIN stock_requests sr ON sri.request_id = sr.id
        WHERE sri.product_id = p.id
          AND sr.target_source_location_id = l.id
          AND sr.status IN ('pending', 'approved')
      ), 0) AS pending_demand_qty
    FROM locations l
    CROSS JOIN products p
    LEFT JOIN inventory_stock s ON s.location_id = l.id AND s.product_id = p.id
    ${whereClause}
    ORDER BY l.id, p.category, p.name
  `, params);

  return rows
    .map((r) => {
      const effectiveSupply = Number(r.available_qty) + Number(r.in_transit_qty) + Number(r.on_order_qty);
      const targetRequired = Number(r.min_stock_level) + Number(r.pending_demand_qty);
      const deficit = Math.max(0, targetRequired - effectiveSupply);
      const isLow = Number(r.available_qty) < Number(r.min_stock_level) || deficit > 0;
      return {
        ...r,
        has_stock_row: Boolean(r.has_stock_row),
        available_qty: Number(r.available_qty),
        in_transit_qty: Number(r.in_transit_qty),
        min_stock_level: Number(r.min_stock_level),
        on_order_qty: Number(r.on_order_qty),
        pending_demand_qty: Number(r.pending_demand_qty),
        suggested_buy_qty: deficit,
        is_low_stock: isLow
      };
    })
    .filter((r) => {
      if (!r.is_low_stock) return false;
      if (r.location_type === 'india_hub') {
        return r.has_stock_row || r.pending_demand_qty > 0;
      }
      return r.has_stock_row;
    });
}

router.get('/overview', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, category, vehicle_model, start_date, end_date } = req.query;

    const filterLocId = scopedLocId || (location_id ? Number(location_id) : null);

    // 1. Stock Summary
    const stockParams = [];
    let stockWhere = 'WHERE l.is_active = 1 AND p.is_active = 1';
    if (filterLocId) {
      stockWhere += ' AND s.location_id = ?';
      stockParams.push(filterLocId);
    }
    if (category) {
      stockWhere += ' AND p.category = ?';
      stockParams.push(category);
    }
    if (vehicle_model) {
      stockWhere += ' AND (p.vehicle_model LIKE ? OR p.compatible_models LIKE ?)';
      stockParams.push(`%${vehicle_model}%`, `%${vehicle_model}%`);
    }

    const [stockSummary] = await pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN p.category = 'vehicle' THEN s.available_qty ELSE 0 END), 0) AS total_vehicles,
        COALESCE(SUM(CASE WHEN p.category = 'part' THEN s.available_qty ELSE 0 END), 0) AS total_parts,
        COALESCE(SUM(s.in_transit_qty), 0) AS total_in_transit_units,
        COALESCE(SUM(CASE WHEN l.type = 'india_hub' THEN s.available_qty ELSE 0 END), 0) AS india_stock_units,
        COALESCE(SUM(CASE WHEN l.type = 'warehouse' THEN s.available_qty ELSE 0 END), 0) AS warehouse_stock_units,
        COALESCE(SUM(CASE WHEN l.type = 'mining_area' THEN s.available_qty ELSE 0 END), 0) AS mining_stock_units,
        COALESCE(SUM(s.available_qty * p.unit_cost), 0) AS estimated_stock_value_inr
      FROM inventory_stock s
      JOIN locations l ON s.location_id = l.id
      JOIN products p ON s.product_id = p.id
      ${stockWhere}
    `, stockParams);

    // 2. Location-wise Breakdown Matrix
    const [locationBreakdown] = await pool.query(`
      SELECT
        l.id AS location_id,
        l.code AS location_code,
        l.name AS location_name,
        l.type AS location_type,
        l.country,
        COALESCE(SUM(CASE WHEN p.category = 'vehicle' THEN s.available_qty ELSE 0 END), 0) AS vehicles_qty,
        COALESCE(SUM(CASE WHEN p.category = 'part' THEN s.available_qty ELSE 0 END), 0) AS parts_qty,
        COALESCE(SUM(s.in_transit_qty), 0) AS in_transit_qty,
        COALESCE(SUM(CASE WHEN p.sku = 'VEH-C200' THEN s.available_qty ELSE 0 END), 0) AS core_200_qty,
        COALESCE(SUM(CASE WHEN p.sku = 'VEH-C1200' THEN s.available_qty ELSE 0 END), 0) AS core_1200_qty
      FROM locations l
      LEFT JOIN inventory_stock s ON s.location_id = l.id
      LEFT JOIN products p ON s.product_id = p.id
        ${category ? 'AND p.category = ?' : ''}
        ${vehicle_model ? 'AND (p.vehicle_model LIKE ? OR p.compatible_models LIKE ?)' : ''}
      WHERE l.is_active = 1 ${filterLocId ? 'AND l.id = ?' : ''}
      GROUP BY l.id
      ORDER BY FIELD(l.type, 'india_hub', 'warehouse', 'mining_area'), l.id
    `, [
      ...(category ? [category] : []),
      ...(vehicle_model ? [`%${vehicle_model}%`, `%${vehicle_model}%`] : []),
      ...(filterLocId ? [filterLocId] : [])
    ]);

    // 3. Pending Purchase Orders (Hidden for warehouse_manager)
    let pendingPOs = [];
    if (!scopedLocId) {
      const [poRows] = await pool.query(`
        SELECT po.id, po.po_number, po.status, po.order_date, po.expected_date, po.total_amount, po.currency,
               s.name AS supplier_name, l.name AS destination_name
        FROM purchase_orders po
        JOIN suppliers s ON po.supplier_id = s.id
        JOIN locations l ON po.destination_location_id = l.id
        WHERE po.status IN ('draft', 'ordered', 'in_transit', 'partially_received')
        ORDER BY po.created_at DESC
        LIMIT 8
      `);
      pendingPOs = poRows;
    }

    // 4. Active In-Transit Shipments
    const trParams = [];
    let trWhere = "WHERE t.status IN ('in_transit', 'pending_approval', 'approved')";
    if (scopedLocId) {
      trWhere += " AND (t.from_location_id = ? OR (t.to_location_id = ? AND t.status NOT IN ('pending_approval', 'approved')))";
      trParams.push(scopedLocId, scopedLocId);
    } else if (filterLocId) {
      trWhere += ' AND (t.from_location_id = ? OR t.to_location_id = ?)';
      trParams.push(filterLocId, filterLocId);
    }
    const [activeTransfers] = await pool.query(`
      SELECT t.id, t.transfer_number, t.transfer_type, t.status, t.dispatch_date, t.expected_arrival_date,
             t.transport_mode, t.tracking_number,
             fl.name AS from_location_name, tl.name AS to_location_name,
             (SELECT COALESCE(SUM(sent_qty), 0) FROM transfer_items WHERE transfer_id = t.id) AS total_units
      FROM transfers t
      JOIN locations fl ON t.from_location_id = fl.id
      JOIN locations tl ON t.to_location_id = tl.id
      ${trWhere}
      ORDER BY t.dispatch_date DESC
      LIMIT 8
    `, trParams);

    // 5. Expenses Summary
    const expParams = [];
    let expWhere = 'WHERE 1=1';
    if (filterLocId) {
      expWhere += ' AND e.location_id = ?';
      expParams.push(filterLocId);
    }
    if (start_date) {
      expWhere += ' AND e.expense_date >= ?';
      expParams.push(start_date);
    }
    if (end_date) {
      expWhere += ' AND e.expense_date <= ?';
      expParams.push(end_date);
    }

    const [expenseSummary] = await pool.query(`
      SELECT
        COALESCE(SUM(e.amount_inr), 0) AS total_expense_inr,
        COALESCE(SUM(CASE WHEN ec.expense_scope = 'purchase' THEN e.amount_inr ELSE 0 END), 0) AS purchase_expense_inr,
        COALESCE(SUM(CASE WHEN ec.expense_scope IN ('export', 'transfer') THEN e.amount_inr ELSE 0 END), 0) AS export_transfer_expense_inr
      FROM expenses e
      JOIN expense_categories ec ON e.category_id = ec.id
      ${expWhere}
    `, expParams);

    const [expenseByScope] = await pool.query(`
      SELECT ec.name AS category_name, ec.expense_scope, COALESCE(SUM(e.amount_inr), 0) AS total_inr
      FROM expenses e
      JOIN expense_categories ec ON e.category_id = ec.id
      ${expWhere}
      GROUP BY ec.id
      ORDER BY total_inr DESC
    `, expParams);

    // 6. Pending Stock Requests
    const srParams = [];
    let srWhere = "WHERE sr.status = 'pending'";
    if (filterLocId) {
      srWhere += ' AND (sr.requesting_location_id = ? OR sr.target_source_location_id = ?)';
      srParams.push(filterLocId, filterLocId);
    }
    const [pendingRequests] = await pool.query(`
      SELECT COUNT(*) AS count FROM stock_requests sr ${srWhere}
    `, srParams);

    // 7. Reorder Alerts ("What Needs to Buy")
    const reorderAlerts = await getReorderAlertsData({
      locationId: location_id,
      category,
      vehicleModel: vehicle_model,
      scopedLocationId: scopedLocId
    });

    res.json({
      kpis: {
        ...stockSummary[0],
        pending_pos_count: pendingPOs.length,
        in_transit_shipments_count: activeTransfers.length,
        pending_requests_count: Number(pendingRequests[0]?.count || 0),
        low_stock_alerts_count: reorderAlerts.length,
        ...expenseSummary[0]
      },
      locationBreakdown,
      pendingPOs,
      activeTransfers,
      expenseByScope,
      reorderAlerts: reorderAlerts.slice(0, 10)
    });
  } catch (err) {
    console.error('Dashboard overview error:', err);
    res.status(500).json({ message: 'Failed to load dashboard', error: err.message });
  }
});

router.get('/reorder-alerts', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { location_id, category, vehicle_model } = req.query;
    const alerts = await getReorderAlertsData({
      locationId: location_id,
      category,
      vehicleModel: vehicle_model,
      scopedLocationId: scopedLocId
    });
    res.json({ alerts });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load reorder alerts', error: err.message });
  }
});

module.exports = router;
