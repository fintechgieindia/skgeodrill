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

function parseTrailingSeries(values, defaultPrefix, defaultWidth = 3) {
  const clean = values.filter((v) => v && !String(v).includes('-OPEN-') && !String(v).includes('-PO-'));
  let prefix = defaultPrefix;
  let width = defaultWidth;
  let maxNum = 0;

  for (const val of clean) {
    const m = String(val).trim().match(/^(.*?)(\d+)$/);
    if (m) {
      prefix = m[1];
      width = m[2].length;
      break;
    }
  }

  for (const val of clean) {
    const str = String(val).trim();
    if (str.startsWith(prefix)) {
      const tail = str.slice(prefix.length);
      if (/^\d+$/.test(tail)) {
        const n = parseInt(tail, 10);
        if (n > maxNum) maxNum = n;
        if (tail.length > width) width = tail.length;
      }
    }
  }

  return { prefix, width, maxNum };
}

/**
 * Generates sequential chassis_no and serial_no values continuing from existing units of a product.
 */
async function generateNextVehicleUnits(conn, productId, sku, count, providedSerials = []) {
  const [existing] = await conn.query(
    'SELECT chassis_no, serial_no FROM vehicle_units WHERE product_id = ? ORDER BY id DESC',
    [productId]
  );
  const [allChassisRows] = await conn.query('SELECT chassis_no FROM vehicle_units');
  const usedChassis = new Set(allChassisRows.map((r) => String(r.chassis_no)));
  const usedSerials = new Set(existing.map((r) => r.serial_no).filter(Boolean).map(String));

  const baseSku = String(sku || `VEH-${productId}`).replace(/^VEH-/i, '').replace(/[^A-Za-z0-9]/g, '');
  const chassisSeries = parseTrailingSeries(existing.map((r) => r.chassis_no), `${baseSku}-`, 3);
  const serialSeries = parseTrailingSeries(existing.map((r) => r.serial_no), `SN-${baseSku}-`, 3);

  const results = [];
  let nextChassisNum = chassisSeries.maxNum;
  let nextSerialNum = serialSeries.maxNum;

  for (let i = 0; i < count; i++) {
    let chassisNo = providedSerials[i] ? String(providedSerials[i]).trim() : '';
    if (!chassisNo) {
      do {
        nextChassisNum += 1;
        chassisNo = `${chassisSeries.prefix}${String(nextChassisNum).padStart(chassisSeries.width, '0')}`;
      } while (usedChassis.has(chassisNo));
    }
    usedChassis.add(chassisNo);

    let serialNo;
    do {
      nextSerialNum += 1;
      serialNo = `${serialSeries.prefix}${String(nextSerialNum).padStart(serialSeries.width, '0')}`;
    } while (usedSerials.has(serialNo));
    usedSerials.add(serialNo);
    results.push({ chassisNo, serialNo });
  }

  return results;
}

/**
 * Returns current calendar date (YYYY-MM-DD) in business timezone (IST) instead of UTC.
 */
function getLocalDateString(timeZone = 'Asia/Kolkata') {
  return new Date().toLocaleDateString('en-CA', { timeZone });
}

module.exports = {
  generateNextCode,
  getSetting,
  ensureStockRow,
  logStockMovement,
  buildPartialUpdate,
  generateNextVehicleUnits,
  getLocalDateString
};
