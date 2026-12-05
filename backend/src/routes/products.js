const express = require('express');
const pool = require('../config/db');
const { authenticate, requirePermission } = require('../middleware/auth');
const { recordAudit } = require('../middleware/audit');
const { buildPartialUpdate, ensureStockRow, logStockMovement } = require('../utils/helpers');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

/**
 * Adds initial opening stock for a newly created product inside an existing DB transaction.
 */
async function applyInitialOpeningStock(conn, { locationId, productId, qty, minStockLevel, remarks, userId }) {
  const numericQty = Number(qty || 0);
  if (numericQty <= 0) return;

  let targetLocId = locationId ? Number(locationId) : null;
  if (!targetLocId) {
    const [hubs] = await conn.query("SELECT id FROM locations WHERE type = 'india_hub' AND is_active = 1 ORDER BY id LIMIT 1");
    targetLocId = hubs[0]?.id || 1;
  }

  await ensureStockRow(conn, targetLocId, productId);
  await conn.query(
    `UPDATE inventory_stock
     SET available_qty = available_qty + ?,
         min_stock_level = COALESCE(min_stock_level, ?)
     WHERE location_id = ? AND product_id = ?`,
    [numericQty, minStockLevel !== undefined && minStockLevel !== '' ? Number(minStockLevel) : null, targetLocId, productId]
  );

  await logStockMovement(conn, {
    locationId: targetLocId,
    productId,
    movementType: 'adjustment',
    qtyChange: numericQty,
    referenceType: 'manual_adjustment',
    referenceCode: 'ADJ',
    remarks: remarks || 'Opening stock from Product Catalog',
    userId
  });
}

/**
 * Registers GET/POST/PUT/DELETE routes for product lookup tables (categories, units).
 */
function registerLookupRoutes({ pathPrefix, table, responseKey, productColumn, label, auditPrefix }) {
  router.get(pathPrefix, authenticate, async (req, res) => {
    try {
      const [rows] = await pool.query(`
        SELECT t.*,
               (SELECT COUNT(*) FROM products p WHERE p.\`${productColumn}\` = t.code AND p.is_active = 1) AS usage_count
        FROM \`${table}\` t
        ORDER BY t.is_system DESC, t.name ASC
      `);
      res.json({ [responseKey]: rows });
    } catch (err) {
      res.status(500).json({ message: `Failed to load ${label}s`, error: err.message });
    }
  });

  router.post(pathPrefix, authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
    try {
      const { name, code } = req.body;
      if (!name || !name.trim()) {
        return res.status(400).json({ message: `${label} name is required` });
      }
      const cleanCode = (code || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      if (!cleanCode) {
        return res.status(400).json({ message: `Valid ${label} name is required` });
      }
      const [result] = await pool.query(
        `INSERT INTO \`${table}\` (code, name, is_system) VALUES (?, ?, 0)`,
        [cleanCode, name.trim()]
      );
      await recordAudit(req.user, `${auditPrefix}_CREATED`, table, result.insertId, `${cleanCode} - ${name.trim()}`);
      res.status(201).json({ id: result.insertId, code: cleanCode, name: name.trim(), message: `${label} added` });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ message: `This ${label.toLowerCase()} already exists` });
      }
      res.status(500).json({ message: `Failed to create ${label.toLowerCase()}`, error: err.message });
    }
  });

  router.put(`${pathPrefix}/:id`, authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { name } = req.body;
      if (!name || !name.trim()) {
        return res.status(400).json({ message: `${label} name is required` });
      }
      await pool.query(`UPDATE \`${table}\` SET name = ? WHERE id = ?`, [name.trim(), id]);
      await recordAudit(req.user, `${auditPrefix}_UPDATED`, table, id, `Renamed to ${name.trim()}`);
      res.json({ message: `${label} updated` });
    } catch (err) {
      res.status(500).json({ message: `Failed to update ${label.toLowerCase()}`, error: err.message });
    }
  });

  router.delete(`${pathPrefix}/:id`, authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [rows] = await pool.query(`SELECT * FROM \`${table}\` WHERE id = ?`, [id]);
      if (!rows.length) return res.status(404).json({ message: `${label} not found` });

      const [inUse] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM products WHERE \`${productColumn}\` = ? AND is_active = 1`,
        [rows[0].code]
      );
      if (Number(inUse[0]?.cnt || 0) > 0) {
        return res.status(400).json({
          message: `Cannot delete "${rows[0].name}" because ${inUse[0].cnt} product(s) use this ${label.toLowerCase()}.`
        });
      }

      await pool.query(`DELETE FROM \`${table}\` WHERE id = ?`, [id]);
      await recordAudit(req.user, `${auditPrefix}_DELETED`, table, id, `Deleted ${rows[0].code}`);
      res.json({ message: `${label} deleted` });
    } catch (err) {
      res.status(500).json({ message: `Failed to delete ${label.toLowerCase()}`, error: err.message });
    }
  });
}

registerLookupRoutes({
  pathPrefix: '/categories',
  table: 'product_categories',
  responseKey: 'categories',
  productColumn: 'category',
  label: 'Category',
  auditPrefix: 'PRODUCT_CATEGORY'
});

registerLookupRoutes({
  pathPrefix: '/units',
  table: 'product_units',
  responseKey: 'units',
  productColumn: 'unit',
  label: 'Unit',
  auditPrefix: 'PRODUCT_UNIT'
});

router.get('/', authenticate, async (req, res) => {
  try {
    const { category, search, vehicle_model, unit, requires_serial, include_inactive } = req.query;
    const params = [];
    let where = include_inactive === 'true' ? 'WHERE 1=1' : 'WHERE p.is_active = 1';
    if (category) {
      where += ' AND p.category = ?';
      params.push(category);
    }
    if (vehicle_model) {
      where += ' AND (p.vehicle_model LIKE ? OR p.compatible_models LIKE ?)';
      params.push(`%${vehicle_model}%`, `%${vehicle_model}%`);
    }
    if (unit) {
      where += ' AND p.unit = ?';
      params.push(unit);
    }
    if (requires_serial === 'true' || requires_serial === '1') {
      where += ' AND p.requires_serial = 1';
    } else if (requires_serial === 'false' || requires_serial === '0') {
      where += ' AND p.requires_serial = 0';
    }
    if (search) {
      where += ' AND (p.name LIKE ? OR p.sku LIKE ? OR p.vehicle_model LIKE ? OR p.compatible_models LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    const [rows] = await pool.query(`
      SELECT p.*,
             COALESCE((
               SELECT SUM(s.available_qty)
               FROM inventory_stock s
               JOIN locations l ON s.location_id = l.id
               WHERE s.product_id = p.id AND l.is_active = 1
             ), 0) AS total_stock_qty
      FROM products p
      ${where}
      ORDER BY p.category, p.name
    `, params);
    res.json({ products: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load products', error: err.message });
  }
});

router.post('/bulk-import', authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { items, mode = 'upsert' } = req.body;
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'Provide at least one product row to import' });
    }

    await conn.beginTransaction();
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    const errors = [];

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const sku = String(row.sku || '').trim().toUpperCase();
      const name = String(row.name || '').trim();
      if (!sku || !name) {
        errors.push(`Row ${i + 1}: SKU and Product Name are required`);
        continue;
      }

      const rawCat = String(row.category || 'part').trim();
      const catCode = rawCat.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'part';
      await conn.query(
        'INSERT IGNORE INTO product_categories (code, name, is_system) VALUES (?, ?, 0)',
        [catCode, rawCat]
      );

      const rawUnit = String(row.unit || (catCode === 'vehicle' ? 'unit' : 'pcs')).trim();
      const unitCode = rawUnit.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'pcs';
      await conn.query(
        'INSERT IGNORE INTO product_units (code, name, is_system) VALUES (?, ?, 0)',
        [unitCode, rawUnit]
      );

      const serialFlag = ['true', '1', 'yes', 'y'].includes(String(row.requires_serial ?? '').toLowerCase())
        ? 1
        : (['false', '0', 'no', 'n'].includes(String(row.requires_serial ?? '').toLowerCase())
          ? 0
          : (catCode === 'vehicle' ? 1 : 0));

      const [existing] = await conn.query('SELECT id FROM products WHERE sku = ?', [sku]);
      if (existing.length) {
        if (mode === 'skip') {
          skipped++;
          continue;
        }
        await conn.query(
          `UPDATE products SET
            name = ?, category = ?, vehicle_model = ?, compatible_models = ?,
            unit = ?, requires_serial = ?, unit_cost = ?, currency = ?, default_min_stock = ?,
            description = ?, is_active = 1
           WHERE id = ?`,
          [
            name,
            catCode,
            row.vehicle_model ? String(row.vehicle_model).trim() : null,
            row.compatible_models ? String(row.compatible_models).trim() : null,
            unitCode,
            serialFlag,
            Number(row.unit_cost || 0),
            String(row.currency || 'INR').trim().toUpperCase(),
            Number(row.default_min_stock ?? 2),
            row.description ? String(row.description).trim() : null,
            existing[0].id
          ]
        );
        updated++;
      } else {
        const [insRes] = await conn.query(
          `INSERT INTO products (sku, name, category, vehicle_model, compatible_models, unit, requires_serial, unit_cost, currency, default_min_stock, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            sku,
            name,
            catCode,
            row.vehicle_model ? String(row.vehicle_model).trim() : null,
            row.compatible_models ? String(row.compatible_models).trim() : null,
            unitCode,
            serialFlag,
            Number(row.unit_cost || 0),
            String(row.currency || 'INR').trim().toUpperCase(),
            Number(row.default_min_stock ?? 2),
            row.description ? String(row.description).trim() : null
          ]
        );
        const openingQty = Number(row.opening_stock ?? row.opening_qty ?? 0);
        if (openingQty > 0) {
          await applyInitialOpeningStock(conn, {
            productId: insRes.insertId,
            qty: openingQty,
            minStockLevel: row.default_min_stock ?? 2,
            remarks: 'Opening stock via Bulk CSV Import',
            userId: req.user.id
          });
        }
        inserted++;
      }
    }

    await conn.commit();
    await recordAudit(req.user, 'PRODUCTS_BULK_IMPORTED', 'product', null, `Inserted: ${inserted}, Updated: ${updated}, Skipped: ${skipped}`);
    res.json({
      inserted,
      updated,
      skipped,
      errors,
      message: `Import complete: ${inserted} added, ${updated} updated, ${skipped} skipped.`
    });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Bulk import failed', error: err.message });
  } finally {
    conn.release();
  }
});

router.post('/', authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      sku, name, category, vehicle_model, compatible_models,
      unit, requires_serial, unit_cost, currency, default_min_stock, description,
      opening_qty, opening_location_id, custom_fields
    } = req.body;

    if (!sku || !name || !category) {
      return res.status(400).json({ message: 'SKU, name, and category are required' });
    }

    const cfJson = await prepareCustomFields('products', custom_fields, null, conn);

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO products (sku, name, category, vehicle_model, compatible_models, unit, requires_serial, unit_cost, currency, default_min_stock, description, custom_fields)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sku.trim().toUpperCase(),
        name.trim(),
        category,
        vehicle_model || null,
        compatible_models || null,
        unit || (category === 'vehicle' ? 'unit' : 'pcs'),
        requires_serial !== undefined ? (requires_serial ? 1 : 0) : (category === 'vehicle' ? 1 : 0),
        Number(unit_cost || 0),
        currency || 'INR',
        Number(default_min_stock ?? 2),
        description || null,
        cfJson
      ]
    );

    if (Number(opening_qty || 0) > 0) {
      await applyInitialOpeningStock(conn, {
        locationId: opening_location_id,
        productId: result.insertId,
        qty: Number(opening_qty),
        minStockLevel: default_min_stock ?? 2,
        remarks: 'Opening stock from Product Catalog',
        userId: req.user.id
      });
    }

    await conn.commit();
    await recordAudit(
      req.user,
      'PRODUCT_CREATED',
      'product',
      result.insertId,
      `${sku} - ${name}${Number(opening_qty || 0) > 0 ? ` (Opening Stock: ${opening_qty})` : ''}`
    );
    res.status(201).json({ id: result.insertId, message: 'Product created' });
  } catch (err) {
    await conn.rollback();
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Product SKU "${req.body.sku}" already exists.` });
    }
    res.status(500).json({ message: 'Failed to create product', error: err.message });
  } finally {
    conn.release();
  }
});

router.put('/:id', authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { clauses, values } = buildPartialUpdate(req.body, {
      sku: 'string',
      name: 'string',
      category: 'string',
      vehicle_model: 'nullable',
      compatible_models: 'nullable',
      unit: 'string',
      requires_serial: 'bool',
      unit_cost: 'number',
      currency: 'string',
      default_min_stock: 'number',
      description: 'nullable',
      is_active: 'bool'
    });
    if (req.body.custom_fields !== undefined) {
      const [existing] = await pool.query('SELECT custom_fields FROM products WHERE id = ?', [id]);
      const cfJson = await prepareCustomFields('products', req.body.custom_fields, existing[0]?.custom_fields);
      clauses.push('`custom_fields` = ?');
      values.push(cfJson);
    }
    if (!clauses.length) {
      return res.status(400).json({ message: 'No fields provided to update' });
    }
    values.push(id);
    await pool.query(`UPDATE products SET ${clauses.join(', ')} WHERE id = ?`, values);
    await recordAudit(req.user, 'PRODUCT_UPDATED', 'product', id, `Updated product ${id}`);
    res.json({ message: 'Product updated' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update product', error: err.message });
  }
});

router.delete('/:id', authenticate, requirePermission('mod:products', 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM products WHERE id = ?', [id]);
    await recordAudit(req.user, 'PRODUCT_DELETED', 'product', id, `Deleted product ${id}`);
    res.json({ message: 'Product deleted' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      await pool.query('UPDATE products SET is_active = 0 WHERE id = ?', [Number(req.params.id)]);
      return res.json({ message: 'Product has transaction history, so it was deactivated instead of deleted.' });
    }
    res.status(500).json({ message: 'Failed to delete product', error: err.message });
  }
});

module.exports = router;
