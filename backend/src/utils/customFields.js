const pool = require('../config/db');

const CUSTOM_FIELD_MODULES = [
  'products',
  'vehicle_units',
  'suppliers',
  'purchase_orders',
  'transfers',
  'stock_requests',
  'expenses',
  'locations',
  'users',
  'expense_categories',
  'inventory_stock'
];

const CUSTOM_FIELD_TYPES = ['text', 'number', 'date', 'select', 'checkbox', 'textarea'];

function parseCustomFieldsJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Validates and normalizes custom field input values against active definitions for a module.
 * Returns a JSON string (or null when empty) ready to store in the row's custom_fields column.
 */
async function prepareCustomFields(moduleKey, rawInput, existingRaw = null, connOrPool = pool) {
  const [defs] = await connOrPool.query(
    `SELECT field_key, label, field_type, options_text, is_required
     FROM custom_field_definitions
     WHERE module_key = ? AND is_active = 1
     ORDER BY sort_order ASC, id ASC`,
    [moduleKey]
  );

  const inputObj = parseCustomFieldsJson(rawInput);
  const existingObj = parseCustomFieldsJson(existingRaw);
  const merged = { ...existingObj };

  for (const def of defs) {
    const key = def.field_key;
    const hasIncoming = Object.prototype.hasOwnProperty.call(inputObj, key);
    let val = hasIncoming ? inputObj[key] : existingObj[key];

    if (def.field_type === 'checkbox') {
      const boolVal = val === true || val === 1 || val === '1' || val === 'true' || val === 'Yes';
      if (def.is_required && !boolVal) {
        const err = new Error(`"${def.label}" is required.`);
        err.statusCode = 400;
        throw err;
      }
      merged[key] = boolVal;
      continue;
    }

    const strVal = val === undefined || val === null ? '' : String(val).trim();
    if (def.is_required && !strVal) {
      const err = new Error(`"${def.label}" is required.`);
      err.statusCode = 400;
      throw err;
    }

    if (!strVal) {
      delete merged[key];
      continue;
    }

    if (def.field_type === 'number') {
      const num = Number(strVal);
      if (Number.isNaN(num)) {
        const err = new Error(`"${def.label}" must be a valid number.`);
        err.statusCode = 400;
        throw err;
      }
      merged[key] = num;
    } else {
      merged[key] = strVal;
    }
  }

  return Object.keys(merged).length ? JSON.stringify(merged) : null;
}

/**
 * Parses row.custom_fields string into a plain JS object on fetched rows.
 */
function attachCustomFields(rows) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((r) => ({
    ...r,
    custom_fields: parseCustomFieldsJson(r.custom_fields)
  }));
}

function formatCustomFieldForReport(def, values) {
  const val = values && typeof values === 'object' ? values[def.field_key] : undefined;
  if (def.field_type === 'checkbox') {
    if (val === undefined || val === null || val === '') return 'No';
    return val === true || val === 1 || val === '1' || val === 'true' ? 'Yes' : 'No';
  }
  if (val === undefined || val === null || val === '') return '-';
  return String(val);
}

/**
 * Fetches active export-enabled custom field definitions for one or more modules.
 */
async function getExportCustomFieldDefs(moduleKeys, connOrPool = pool) {
  const keys = Array.isArray(moduleKeys) ? moduleKeys : [moduleKeys];
  if (!keys.length) return [];
  const [defs] = await connOrPool.query(
    `SELECT module_key, field_key, label, field_type
     FROM custom_field_definitions
     WHERE module_key IN (?) AND is_active = 1 AND show_in_export = 1
     ORDER BY sort_order ASC, id ASC`,
    [keys]
  );
  return defs;
}

module.exports = {
  CUSTOM_FIELD_MODULES,
  CUSTOM_FIELD_TYPES,
  parseCustomFieldsJson,
  prepareCustomFields,
  attachCustomFields,
  formatCustomFieldForReport,
  getExportCustomFieldDefs
};
