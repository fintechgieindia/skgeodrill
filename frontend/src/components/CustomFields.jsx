import React, { useEffect, useState } from 'react';
import api from '../api/client';

export const CUSTOM_FIELD_MODULE_OPTIONS = [
  {
    key: 'products',
    label: 'Product Catalog',
    description: 'Add extra specs, HS code, warranty, or brand fields on products & vehicles.',
    builtInFields: [
      { label: 'SKU', key: 'sku', type: 'text', required: true },
      { label: 'Product Name', key: 'name', type: 'text', required: true },
      { label: 'Category', key: 'category', type: 'select', required: true },
      { label: 'Vehicle Model', key: 'vehicle_model', type: 'text' },
      { label: 'Compatible Models', key: 'compatible_models', type: 'text' },
      { label: 'Unit', key: 'unit', type: 'select', required: true },
      { label: 'Requires Serial', key: 'requires_serial', type: 'checkbox' },
      { label: 'Base Cost', key: 'unit_cost', type: 'number' },
      { label: 'Currency', key: 'currency', type: 'text' },
      { label: 'Default Min Stock', key: 'default_min_stock', type: 'number' },
      { label: 'Description', key: 'description', type: 'textarea' }
    ]
  },
  {
    key: 'vehicle_units',
    label: 'Vehicle Tracker (Chassis)',
    description: 'Track insurance expiry, RC number, driver, or inspection fields per rig.',
    builtInFields: [
      { label: 'Vehicle Product', key: 'product_id', type: 'select', required: true },
      { label: 'Chassis Number', key: 'chassis_no', type: 'text', required: true },
      { label: 'Engine Number', key: 'engine_no', type: 'text' },
      { label: 'Serial Number', key: 'serial_no', type: 'text' },
      { label: 'Current Location', key: 'current_location_id', type: 'select', required: true },
      { label: 'Status', key: 'status', type: 'select' },
      { label: 'Notes', key: 'notes', type: 'text' }
    ]
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    description: 'Track GSTIN, payment terms, bank ref, or supplier category.',
    builtInFields: [
      { label: 'Supplier Code', key: 'code', type: 'text', required: true },
      { label: 'Supplier Name', key: 'name', type: 'text', required: true },
      { label: 'Contact Person', key: 'contact_person', type: 'text' },
      { label: 'Phone', key: 'phone', type: 'text' },
      { label: 'Email', key: 'email', type: 'text' },
      { label: 'Country', key: 'country', type: 'select' },
      { label: 'City', key: 'city', type: 'text' },
      { label: 'Currency', key: 'currency', type: 'text' },
      { label: 'Lead Time (Days)', key: 'lead_time_days', type: 'number' }
    ]
  },
  {
    key: 'purchase_orders',
    label: 'Purchase Orders',
    description: 'Track quotation ref, payment mode, delivery terms, or PO priority.',
    builtInFields: [
      { label: 'Supplier', key: 'supplier_id', type: 'select', required: true },
      { label: 'Order Date', key: 'order_date', type: 'date' },
      { label: 'Expected Date (ETA)', key: 'expected_date', type: 'date' },
      { label: 'Status', key: 'status', type: 'select' },
      { label: 'GST %', key: 'gst_percent', type: 'number' },
      { label: 'Items (Product / Qty / Cost / GST)', key: 'items', type: 'list', required: true },
      { label: 'Notes', key: 'notes', type: 'text' }
    ]
  },
  {
    key: 'transfers',
    label: 'Exports & Transfers',
    description: 'Track container weight, driver phone, seal no, vessel name, or port.',
    builtInFields: [
      { label: 'From Location', key: 'from_location_id', type: 'select', required: true },
      { label: 'To Location', key: 'to_location_id', type: 'select', required: true },
      { label: 'Transport Mode', key: 'transport_mode', type: 'select', required: true },
      { label: 'Expected Arrival', key: 'expected_arrival_date', type: 'date' },
      { label: 'Tracking / Vessel / AWB', key: 'tracking_number', type: 'text' },
      { label: 'Items (Product / Qty / Chassis)', key: 'items', type: 'list', required: true },
      { label: 'Notes', key: 'notes', type: 'text' }
    ]
  },
  {
    key: 'stock_requests',
    label: 'Stock Requests (Indents)',
    description: 'Track project code, site engineer, or approval ref on indents.',
    builtInFields: [
      { label: 'Requesting Warehouse', key: 'requesting_location_id', type: 'select', required: true },
      { label: 'Priority', key: 'priority', type: 'select' },
      { label: 'Needed By', key: 'needed_by', type: 'date' },
      { label: 'Requested Items', key: 'items', type: 'list', required: true },
      { label: 'Notes', key: 'notes', type: 'text' }
    ]
  },
  {
    key: 'expenses',
    label: 'Expenses',
    description: 'Track voucher no, payment mode, approver, or GST claim status.',
    builtInFields: [
      { label: 'Category', key: 'category_id', type: 'select', required: true },
      { label: 'Location', key: 'location_id', type: 'select', required: true },
      { label: 'Linked PO / Shipment', key: 'po_id / transfer_id', type: 'select' },
      { label: 'Expense Date', key: 'expense_date', type: 'date', required: true },
      { label: 'Amount (INR)', key: 'amount', type: 'number', required: true },
      { label: 'Vendor / Payee', key: 'vendor_or_payee', type: 'text' },
      { label: 'Invoice / Receipt Ref', key: 'invoice_ref', type: 'text' }
    ]
  },
  {
    key: 'locations',
    label: 'Warehouses & Mining Areas',
    description: 'Track capacity, lease expiry, mine permit, or regional zone.',
    builtInFields: [
      { label: 'Location Code', key: 'code', type: 'text', required: true },
      { label: 'Name', key: 'name', type: 'text', required: true },
      { label: 'Type', key: 'type', type: 'select', required: true },
      { label: 'Country', key: 'country', type: 'select' },
      { label: 'City', key: 'city', type: 'text' },
      { label: 'Currency', key: 'currency', type: 'text' },
      { label: 'Manager', key: 'manager_name', type: 'text' },
      { label: 'Phone', key: 'phone', type: 'text' }
    ]
  },
  {
    key: 'users',
    label: 'Users & Staff Accounts',
    description: 'Track Employee ID, badge number, license no, department, or emergency contact.',
    builtInFields: [
      { label: 'Full Name', key: 'name', type: 'text', required: true },
      { label: 'Username / Email', key: 'email', type: 'text', required: true },
      { label: 'Role', key: 'role_id', type: 'select', required: true },
      { label: 'Assigned Location', key: 'location_id', type: 'select', required: true },
      { label: 'Phone', key: 'phone', type: 'text' },
      { label: 'Status', key: 'is_active', type: 'checkbox' }
    ]
  },
  {
    key: 'expense_categories',
    label: 'Expense Categories',
    description: 'Track accounting ledger code, tax category, or cost center per expense category.',
    builtInFields: [
      { label: 'Code', key: 'code', type: 'text', required: true },
      { label: 'Category Name', key: 'name', type: 'text', required: true },
      { label: 'Scope', key: 'expense_scope', type: 'select', required: true }
    ]
  },
  {
    key: 'inventory_stock',
    label: 'Live Stock / Adjustments',
    description: 'Track bin/rack location, batch number, inspection status, or audit tag per location stock.',
    builtInFields: [
      { label: 'Location', key: 'location_id', type: 'select', required: true },
      { label: 'Product', key: 'product_id', type: 'select', required: true },
      { label: 'Available Qty', key: 'available_qty', type: 'number' },
      { label: 'Min Stock Level', key: 'min_stock_level', type: 'number' },
      { label: 'Remarks', key: 'remarks', type: 'text' }
    ]
  }
];

export const CUSTOM_FIELD_TYPE_OPTIONS = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown Select' },
  { value: 'checkbox', label: 'Checkbox (Yes / No)' },
  { value: 'textarea', label: 'Long Text (Notes)' }
];

export function useCustomFields(moduleKey) {
  const [fields, setFields] = useState([]);

  const reload = async () => {
    if (!moduleKey) return;
    try {
      const res = await api.get('/settings/custom-fields', {
        params: { module: moduleKey, active_only: 'true' }
      });
      setFields(res.data?.fields || []);
    } catch {
      setFields([]);
    }
  };

  useEffect(() => {
    reload();
  }, [moduleKey]);

  return {
    fields,
    tableFields: fields.filter((f) => Boolean(f.show_in_table)),
    exportFields: fields.filter((f) => Boolean(f.show_in_export)),
    reload
  };
}

export function formatCustomFieldValue(field, values) {
  const val = values && typeof values === 'object' ? values[field.field_key] : undefined;
  if (field.field_type === 'checkbox') {
    if (val === undefined || val === null || val === '') return 'No';
    return val === true || val === 1 || val === '1' || val === 'true' ? 'Yes' : 'No';
  }
  if (val === undefined || val === null || val === '') return '—';
  return String(val);
}

export function getCustomFieldExportObj(exportFields, values) {
  const out = {};
  for (const f of exportFields || []) {
    out[f.field_key] = formatCustomFieldValue(f, values);
  }
  return out;
}

export function CustomFieldInputs({ fields, values, onChange }) {
  if (!fields || !fields.length) return null;
  const current = values && typeof values === 'object' ? values : {};

  const setFieldVal = (key, val) => {
    onChange({ ...current, [key]: val });
  };

  return (
    <div className="pt-3 mt-2 border-t border-slate-200 space-y-3">
      <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
        Custom Fields
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map((f) => {
          const val = current[f.field_key];
          if (f.field_type === 'checkbox') {
            return (
              <label
                key={f.id}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={val === true || val === 1 || val === '1' || val === 'true'}
                  onChange={(e) => setFieldVal(f.field_key, e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>
                  {f.label}
                  {f.is_required ? ' *' : ''}
                </span>
              </label>
            );
          }

          if (f.field_type === 'textarea') {
            return (
              <div key={f.id} className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {f.label}{f.is_required ? ' *' : ''}
                </label>
                <textarea
                  rows={2}
                  required={Boolean(f.is_required)}
                  value={val ?? ''}
                  onChange={(e) => setFieldVal(f.field_key, e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            );
          }

          if (f.field_type === 'select') {
            const opts = String(f.options_text || '')
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean);
            return (
              <div key={f.id}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {f.label}{f.is_required ? ' *' : ''}
                </label>
                <select
                  required={Boolean(f.is_required)}
                  value={val ?? ''}
                  onChange={(e) => setFieldVal(f.field_key, e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select {f.label}</option>
                  {opts.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
            );
          }

          return (
            <div key={f.id}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {f.label}{f.is_required ? ' *' : ''}
              </label>
              <input
                type={f.field_type === 'number' ? 'number' : (f.field_type === 'date' ? 'date' : 'text')}
                step={f.field_type === 'number' ? 'any' : undefined}
                required={Boolean(f.is_required)}
                value={val ?? ''}
                onChange={(e) => setFieldVal(f.field_key, e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CustomFieldBadges({ fields, values }) {
  if (!fields || !fields.length) return null;
  const items = fields.filter((f) => {
    const v = values?.[f.field_key];
    return f.field_type === 'checkbox'
      ? v !== undefined && v !== null && v !== ''
      : v !== undefined && v !== null && String(v).trim() !== '';
  });
  if (!items.length) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {items.map((f) => (
        <span
          key={f.id}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] text-slate-700"
        >
          <span className="font-semibold text-slate-500">{f.label}:</span>
          <span className="font-medium text-slate-900">{formatCustomFieldValue(f, values)}</span>
        </span>
      ))}
    </div>
  );
}
