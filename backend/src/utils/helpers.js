const pool = require('../config/db');

/**
 * Generates sequential document codes like PO-2026-0004.
 */
async function generateNextCode(table, column, prefix) {
  const [rows] = await pool.query(
    `SELECT \`${column}\` AS code FROM \`${table}\` WHERE \`${column}\` LIKE ? ORDER BY id DESC LIMIT 1`,
    [`${prefix}%`]
  );
  if (!rows.length) {
    return `${prefix}0001`;
  }
  const lastCode = rows[0].code || '';
  const suffix = lastCode.slice(prefix.length);
  const nextNum = (parseInt(suffix, 10) || 0) + 1;
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

/**
 * Gets a setting value from system_settings with a fallback.
 */
async function getSetting(key, defaultValue = '') {
  const [rows] = await pool.query('SELECT setting_value FROM system_settings WHERE setting_key = ?', [key]);
  return rows.length ? rows[0].setting_value : defaultValue;
}

/**
 * Upserts inventory_stock for (location_id, product_id).
 */
async function ensureStockRow(conn, locationId, productId) {
  await conn.query(
    `INSERT IGNORE INTO inventory_stock (location_id, product_id, available_qty, in_transit_qty, reserved_qty, damaged_qty)
     VALUES (?, ?, 0, 0, 0, 0)`,
    [locationId, productId]
  );
}

/**
 * Logs a stock movement row in stock_ledger.
 */
async function logStockMovement(conn, { locationId, productId, movementType, qtyChange, referenceType, referenceId, referenceCode, remarks, userId }) {
  await conn.query(
    `INSERT INTO stock_ledger (location_id, product_id, movement_type, qty_change, reference_type, reference_id, reference_code, remarks, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [locationId, productId, movementType, qtyChange, referenceType, referenceId, referenceCode, remarks || null, userId || null]
  );
}

/**
 * Builds parameterized SQL SET clauses only for fields explicitly present in body.
 */
function buildPartialUpdate(body, fieldTypes) {
  const clauses = [];
  const values = [];
  for (const [field, kind] of Object.entries(fieldTypes)) {
    if (body[field] === undefined) continue;
    clauses.push(`\`${field}\` = ?`);
    const raw = body[field];
    if (kind === 'bool') {
      values.push(raw ? 1 : 0);
    } else if (kind === 'number') {
      values.push(raw === '' || raw === null ? null : Number(raw));
    } else if (kind === 'nullable') {
      values.push(raw === '' || raw === null ? null : raw);
    } else {
      values.push(raw);
    }
  }
  return { clauses, values };
}

module.exports = {
  generateNextCode,
  getSetting,
  ensureStockRow,
  logStockMovement,
  buildPartialUpdate
};
