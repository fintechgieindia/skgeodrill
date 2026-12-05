const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRoles, requirePermission, isWarehouseScoped } = require('../middleware/auth');
const { generateNextCode, getSetting } = require('../utils/helpers');
const { recordAudit } = require('../middleware/audit');
const { notifyExpenseRecorded } = require('../utils/mailer');
const { prepareCustomFields, attachCustomFields } = require('../utils/customFields');

const router = express.Router();

const FALLBACK_INR_RATES = {
  INR: 1, USD: 84.5, EUR: 90.2, GBP: 107.0, AED: 23.0, SAR: 22.5, QAR: 23.2,
  OMR: 219.5, KWD: 275.0, BHD: 224.0, GHS: 5.4, ZAR: 4.7, KES: 0.65, TZS: 0.032,
  UGX: 0.023, ZMW: 3.1, NGN: 0.052, ETB: 0.68, BWP: 6.2, NAD: 4.7, MZN: 1.32,
  EGP: 1.7, MAD: 8.5, AUD: 55.2, NZD: 50.0, CAD: 60.5, SGD: 63.0, MYR: 19.0,
  THB: 2.45, IDR: 0.0053, PHP: 1.44, VND: 0.0033, CNY: 11.65, HKD: 10.85,
  TWD: 2.6, JPY: 0.56, KRW: 0.061, CHF: 95.5, SEK: 7.8, NOK: 7.6, DKK: 12.1,
  PLN: 20.8, RUB: 0.85, TRY: 2.45, BRL: 14.2, MXN: 4.15, PKR: 0.30, BDT: 0.70,
  LKR: 0.29, NPR: 0.625
};

const PRIORITY_CURRENCIES = ['INR', 'USD', 'GHS', 'EUR', 'GBP', 'AED', 'ZAR', 'AUD', 'CAD', 'SGD', 'CNY', 'JPY', 'KES', 'ZMW', 'TZS', 'NGN', 'SAR'];

let fxCache = null;
let fxCacheAt = 0;

function getCurrencyLabel(code, displayNames) {
  try {
    return displayNames ? (displayNames.of(code) || code) : code;
  } catch {
    return code;
  }
}

router.get('/exchange-rates', authenticate, async (req, res) => {
  try {
    const now = Date.now();
    if (fxCache && now - fxCacheAt < 6 * 60 * 60 * 1000) {
      return res.json(fxCache);
    }

    const rateMap = { ...FALLBACK_INR_RATES };
    let source = 'fallback';
    let updatedAt = new Date().toISOString();

    try {
      const resp = await fetch('https://open.er-api.com/v6/latest/INR', {
        signal: AbortSignal.timeout(4000)
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.result === 'success' && data.rates) {
          for (const [code, perInr] of Object.entries(data.rates)) {
            if (perInr > 0) {
              rateMap[code] = code === 'INR' ? 1 : Number((1 / perInr).toFixed(4));
            }
          }
          source = 'live';
          updatedAt = data.time_last_update_utc || updatedAt;
        }
      }
    } catch {
      // Offline / firewall fallback uses built-in rates cleanly
    }

    if (typeof Intl.supportedValuesOf === 'function') {
      for (const c of Intl.supportedValuesOf('currency')) {
        if (!(c in rateMap)) rateMap[c] = null;
      }
    }

    const displayNames = typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['en'], { type: 'currency' })
      : null;

    const currencies = Object.entries(rateMap)
      .map(([code, rate]) => ({
        code,
        name: getCurrencyLabel(code, displayNames),
        rate_to_inr: rate
      }))
      .sort((a, b) => {
        const pa = PRIORITY_CURRENCIES.indexOf(a.code);
        const pb = PRIORITY_CURRENCIES.indexOf(b.code);
        if (pa !== -1 || pb !== -1) {
          return (pa === -1 ? 999 : pa) - (pb === -1 ? 999 : pb);
        }
        return a.code.localeCompare(b.code);
      });

    fxCache = { source, updated_at: updatedAt, currencies };
    fxCacheAt = now;
    res.json(fxCache);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load exchange rates', error: err.message });
  }
});

// Expense Scopes (Dynamic)
router.get('/scopes', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT es.*,
             (SELECT COUNT(*) FROM expense_categories ec WHERE ec.expense_scope = es.code) AS usage_count
      FROM expense_scopes es
      ORDER BY es.is_system DESC, es.name ASC
    `);
    res.json({ scopes: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load expense scopes', error: err.message });
  }
});

router.post('/scopes', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const { name, code } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Scope name is required' });
    }
    const cleanCode = (code || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!cleanCode) {
      return res.status(400).json({ message: 'Valid scope name/code is required' });
    }
    const [result] = await pool.query(
      'INSERT INTO expense_scopes (code, name, is_system) VALUES (?, ?, 0)',
      [cleanCode, name.trim()]
    );
    await recordAudit(req.user, 'EXPENSE_SCOPE_CREATED', 'expense_scope', result.insertId, `${cleanCode} - ${name.trim()}`);
    res.status(201).json({ id: result.insertId, code: cleanCode, name: name.trim(), message: 'Expense scope added' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'This expense scope already exists' });
    }
    res.status(500).json({ message: 'Failed to create expense scope', error: err.message });
  }
});

router.put('/scopes/:id', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Scope name is required' });
    }
    await pool.query('UPDATE expense_scopes SET name = ? WHERE id = ?', [name.trim(), id]);
    await recordAudit(req.user, 'EXPENSE_SCOPE_UPDATED', 'expense_scope', id, `Renamed to ${name.trim()}`);
    res.json({ message: 'Expense scope updated' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update expense scope', error: err.message });
  }
});

router.delete('/scopes/:id', authenticate, requireRoles('owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM expense_scopes WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ message: 'Expense scope not found' });

    const [inUse] = await pool.query('SELECT COUNT(*) AS cnt FROM expense_categories WHERE expense_scope = ?', [rows[0].code]);
    if (Number(inUse[0]?.cnt || 0) > 0) {
      return res.status(400).json({ message: `Cannot delete "${rows[0].name}" because ${inUse[0].cnt} category(s) use this scope.` });
    }

    await pool.query('DELETE FROM expense_scopes WHERE id = ?', [id]);
    await recordAudit(req.user, 'EXPENSE_SCOPE_DELETED', 'expense_scope', id, `Deleted ${rows[0].code}`);
    res.json({ message: 'Expense scope deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete expense scope', error: err.message });
  }
});

router.get('/categories', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM expense_categories ORDER BY expense_scope, name');
    res.json({ categories: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load expense categories', error: err.message });
  }
});

router.post('/categories', authenticate, requirePermission('mod:settings_expense_categories', 'owner'), async (req, res) => {
  try {
    const { code, name, expense_scope, custom_fields } = req.body;
    if (!code || !name) {
      return res.status(400).json({ message: 'Code and name are required' });
    }
    const cfJson = await prepareCustomFields('expense_categories', custom_fields);
    const cleanCode = code.trim().toUpperCase();
    const [result] = await pool.query(
      'INSERT INTO expense_categories (code, name, expense_scope, custom_fields) VALUES (?, ?, ?, ?)',
      [cleanCode, name.trim(), expense_scope || 'export', cfJson]
    );
    res.status(201).json({ id: result.insertId, message: 'Expense category created' });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: `Category code "${String(req.body.code || '').trim().toUpperCase()}" already exists. Please use a different code.` });
    }
    res.status(500).json({ message: 'Failed to create category', error: err.message });
  }
});

router.put('/categories/:id', authenticate, requirePermission('mod:settings_expense_categories', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM expense_categories WHERE id = ?', [id]);
    if (!existing.length) {
      return res.status(404).json({ message: 'Expense category not found' });
    }
    const { name, expense_scope, custom_fields } = req.body;
    const cfJson = custom_fields !== undefined
      ? await prepareCustomFields('expense_categories', custom_fields, existing[0].custom_fields)
      : existing[0].custom_fields;
    await pool.query(
      'UPDATE expense_categories SET name = ?, expense_scope = ?, custom_fields = ? WHERE id = ?',
      [name ? name.trim() : existing[0].name, expense_scope || existing[0].expense_scope, cfJson, id]
    );
    res.json({ message: 'Expense category updated' });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    res.status(500).json({ message: 'Failed to update category', error: err.message });
  }
});

router.delete('/categories/:id', authenticate, requirePermission('mod:settings_expense_categories', 'owner'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM expense_categories WHERE id = ?', [id]);
    res.json({ message: 'Expense category deleted' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(400).json({ message: 'Category is used by existing expenses and cannot be deleted.' });
    }
    res.status(500).json({ message: 'Failed to delete category', error: err.message });
  }
});

router.get('/', authenticate, async (req, res) => {
  try {
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const { scope, location_id, start_date, end_date } = req.query;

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
      if (scope === 'purchase') {
        where += " AND (e.entry_scope = 'purchase' OR (e.entry_scope IS NULL AND (ec.expense_scope = 'purchase' OR (ec.expense_scope NOT IN ('export', 'transfer') AND e.transfer_id IS NULL))))";
      } else if (scope === 'export_transfer') {
        where += " AND (e.entry_scope = 'export_transfer' OR (e.entry_scope IS NULL AND (ec.expense_scope IN ('export', 'transfer') OR (ec.expense_scope <> 'purchase' AND e.transfer_id IS NOT NULL))))";
      } else {
        where += ' AND ec.expense_scope = ?';
        params.push(scope);
      }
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
      SELECT e.*, ec.name AS category_name, ec.expense_scope,
             l.name AS location_name, l.code AS location_code,
             po.po_number, t.transfer_number, t.transfer_type,
             u.name AS created_by_name
      FROM expenses e
      JOIN expense_categories ec ON e.category_id = ec.id
      JOIN locations l ON e.location_id = l.id
      LEFT JOIN purchase_orders po ON e.po_id = po.id
      LEFT JOIN transfers t ON e.transfer_id = t.id
      LEFT JOIN users u ON e.created_by = u.id
      ${where}
      ORDER BY e.expense_date DESC, e.id DESC
    `, params);

    res.json({ expenses: attachCustomFields(rows) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load expenses', error: err.message });
  }
});

router.post('/', authenticate, requirePermission(['mod:expenses_purchase', 'mod:expenses_export'], 'owner', 'india_manager', 'warehouse_manager'), async (req, res) => {
  try {
    const {
      category_id, location_id, po_id, transfer_id,
      expense_date, amount, currency, exchange_rate_to_inr,
      vendor_or_payee, invoice_ref, entry_scope, notes, custom_fields
    } = req.body;

    const locId = isWarehouseScoped(req.user) ? req.user.location_id : Number(location_id);
    if (!category_id || !locId || !amount) {
      return res.status(400).json({ message: 'Category, location, and amount are required' });
    }

    const cfJson = await prepareCustomFields('expenses', custom_fields);
    const prefix = await getSetting('expense_prefix', 'EXP-2026-');
    const expNumber = await generateNextCode('expenses', 'expense_number', prefix);
    const rate = Number(exchange_rate_to_inr || 1);
    const amountInr = Number(amount) * rate;

    const [result] = await pool.query(
      `INSERT INTO expenses (expense_number, category_id, location_id, po_id, transfer_id, expense_date, amount, currency, exchange_rate_to_inr, amount_inr, vendor_or_payee, invoice_ref, entry_scope, notes, custom_fields, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        expNumber,
        Number(category_id),
        locId,
        po_id ? Number(po_id) : null,
        transfer_id ? Number(transfer_id) : null,
        expense_date || new Date().toISOString().slice(0, 10),
        Number(amount),
        currency || 'INR',
        rate,
        amountInr,
        vendor_or_payee || null,
        invoice_ref || null,
        entry_scope || null,
        notes || null,
        cfJson,
        req.user.id
      ]
    );

    await recordAudit(req.user, 'EXPENSE_CREATED', 'expense', result.insertId, `${expNumber}: ${amount} ${currency || 'INR'}`);
    notifyExpenseRecorded(result.insertId, req.user.name);
    res.status(201).json({ id: result.insertId, expense_number: expNumber, message: 'Expense recorded' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to create expense', error: err.message });
  }
});

router.put('/:id', authenticate, requirePermission(['mod:expenses_purchase', 'mod:expenses_export'], 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    const {
      category_id, location_id, po_id, transfer_id,
      expense_date, amount, currency, exchange_rate_to_inr,
      vendor_or_payee, invoice_ref, notes, custom_fields
    } = req.body;

    const targetLocId = scopedLocId || Number(location_id);
    if (!category_id || !targetLocId || !amount) {
      return res.status(400).json({ message: 'Category, location, and amount are required' });
    }

    let cfClause = '';
    const extraParams = [];
    if (custom_fields !== undefined) {
      const [existing] = await pool.query('SELECT custom_fields FROM expenses WHERE id = ?', [id]);
      const cfJson = await prepareCustomFields('expenses', custom_fields, existing[0]?.custom_fields);
      cfClause = ', custom_fields = ?';
      extraParams.push(cfJson);
    }

    const rate = Number(exchange_rate_to_inr || 1);
    const amountInr = Number(amount) * rate;

    const [result] = await pool.query(
      `UPDATE expenses
       SET category_id = ?, location_id = ?, po_id = ?, transfer_id = ?, expense_date = ?,
           amount = ?, currency = ?, exchange_rate_to_inr = ?, amount_inr = ?,
           vendor_or_payee = ?, invoice_ref = ?, notes = ?${cfClause}
       WHERE id = ?${scopedLocId ? ' AND location_id = ?' : ''}`,
      [
        Number(category_id),
        targetLocId,
        po_id ? Number(po_id) : null,
        transfer_id ? Number(transfer_id) : null,
        expense_date || new Date().toISOString().slice(0, 10),
        Number(amount),
        currency || 'INR',
        rate,
        amountInr,
        vendor_or_payee || null,
        invoice_ref || null,
        notes || null,
        ...extraParams,
        id,
        ...(scopedLocId ? [scopedLocId] : [])
      ]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Expense not found' });
    }
    await recordAudit(req.user, 'EXPENSE_UPDATED', 'expense', id, `Updated amount to ${amountInr} INR`);
    res.json({ message: 'Expense updated' });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message });
    res.status(500).json({ message: 'Failed to update expense', error: err.message });
  }
});

router.delete('/:id', authenticate, requirePermission(['mod:expenses_purchase', 'mod:expenses_export'], 'owner', 'india_manager'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const scopedLocId = isWarehouseScoped(req.user) ? req.user.location_id : null;
    await pool.query(`DELETE FROM expenses WHERE id = ?${scopedLocId ? ' AND location_id = ?' : ''}`, scopedLocId ? [id, scopedLocId] : [id]);
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete expense', error: err.message });
  }
});

/**
 * Landed Cost Summary: Purchase Cost + Export/Transfer Expenses by Shipment & Location.
 */
router.get('/landed-cost', authenticate, requirePermission('mod:landed_cost', 'owner', 'india_manager'), async (req, res) => {
  try {
    const [shipmentCosts] = await pool.query(`
      SELECT
        t.id AS transfer_id,
        t.transfer_number,
        t.transfer_type,
        t.status,
        t.dispatch_date,
        fl.name AS from_location,
        tl.name AS to_location,
        COALESCE((SELECT SUM(ti.sent_qty) FROM transfer_items ti WHERE ti.transfer_id = t.id), 0) AS total_units,
        COALESCE((SELECT SUM(ti.sent_qty * p.unit_cost) FROM transfer_items ti JOIN products p ON ti.product_id = p.id WHERE ti.transfer_id = t.id), 0) AS base_product_value_inr,
        COALESCE((SELECT SUM(e.amount_inr) FROM expenses e WHERE e.transfer_id = t.id), 0) AS logistics_expense_inr
      FROM transfers t
      JOIN locations fl ON t.from_location_id = fl.id
      JOIN locations tl ON t.to_location_id = tl.id
      ORDER BY t.dispatch_date DESC
    `);

    const [locationTotals] = await pool.query(`
      SELECT l.id, l.name, l.type, l.country,
             COALESCE(SUM(e.amount_inr), 0) AS total_expense_inr,
             COUNT(e.id) AS expense_entries
      FROM locations l
      LEFT JOIN expenses e ON e.location_id = l.id
      GROUP BY l.id
      ORDER BY total_expense_inr DESC
    `);

    res.json({
      shipmentCosts: shipmentCosts.map((s) => ({
        ...s,
        base_product_value_inr: Number(s.base_product_value_inr),
        logistics_expense_inr: Number(s.logistics_expense_inr),
        total_landed_cost_inr: Number(s.base_product_value_inr) + Number(s.logistics_expense_inr)
      })),
      locationTotals
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to compute landed cost', error: err.message });
  }
});

module.exports = router;
