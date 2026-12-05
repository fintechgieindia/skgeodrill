import React, { useEffect, useState } from 'react';
import {
  Package, Plus, Edit2, Trash2, Tag, Search, Filter,
  Upload, Download, FileSpreadsheet, FileText
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import {
  ProductCategorySelect,
  ManageProductCategoriesModal,
  ProductUnitSelect,
  ManageProductUnitsModal
} from '../components/QuickAddModals';
import { formatCurrency, downloadCSV, downloadPDF, parseCSV } from '../utils/format';
import { useCustomFields, CustomFieldInputs, formatCustomFieldValue, getCustomFieldExportObj } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

const EMPTY = {
  sku: '', name: '', category: 'vehicle', vehicle_model: '', compatible_models: '',
  unit: 'unit', requires_serial: false, unit_cost: '', currency: 'INR', default_min_stock: 2,
  description: '', opening_qty: '', opening_location_id: '', custom_fields: {}
};

const SAMPLE_CSV_ROWS = [
  {
    sku: 'VEH-C200-NEW',
    name: 'Core 200 Drilling Rig',
    category: 'vehicle',
    vehicle_model: 'Core 200',
    compatible_models: 'Core 200',
    unit: 'unit',
    requires_serial: 'false',
    unit_cost: '4500000',
    currency: 'INR',
    default_min_stock: '2',
    opening_stock: '0',
    description: 'Surface and underground drilling vehicle'
  },
  {
    sku: 'PRT-FIL-SAMPLE',
    name: 'Hydraulic Return Filter Element',
    category: 'part',
    vehicle_model: 'Core 200',
    compatible_models: 'Core 200, Core 1200',
    unit: 'pcs',
    requires_serial: 'false',
    unit_cost: '4500',
    currency: 'INR',
    default_min_stock: '10',
    description: 'OEM replacement filter'
  }
];

export default function Products() {
  const { refreshBadges } = useAuth();
  const { fields: customFields, tableFields, exportFields } = useCustomFields('products');
  const [products, setProducts] = useState([]);
  const bulk = useBulkSelect(products);
  const [allModels, setAllModels] = useState([]);
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const [locations, setLocations] = useState([]);
  const [filters, setFilters] = useState({
    category: '',
    search: '',
    vehicle_model: '',
    unit: '',
    requires_serial: ''
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [catsModalOpen, setCatsModalOpen] = useState(false);
  const [unitsModalOpen, setUnitsModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);

  const [importRows, setImportRows] = useState([]);
  const [importMode, setImportMode] = useState('upsert');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const loadLookups = async () => {
    try {
      const [cRes, uRes, lRes, allPRes] = await Promise.all([
        api.get('/products/categories'),
        api.get('/products/units'),
        api.get('/settings/locations', { params: { active_only: 'true' } }),
        api.get('/products')
      ]);
      setCategories(cRes.data.categories || []);
      setUnits(uRes.data.units || []);
      setLocations(lRes.data.locations || []);
      const models = [...new Set((allPRes.data.products || []).map((p) => p.vehicle_model).filter(Boolean))];
      setAllModels(models);
    } catch {
      // ignore
    }
  };

  const loadProducts = async () => {
    const params = {};
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== '') params[k] = v;
    });
    const res = await api.get('/products', { params });
    setProducts(res.data.products || []);
  };

  const loadAll = async () => {
    await Promise.all([loadProducts(), loadLookups()]);
    refreshBadges();
  };

  useEffect(() => {
    loadLookups();
  }, []);

  useEffect(() => {
    loadProducts();
  }, [filters]);

  const openNew = () => {
    const hub = locations.find((l) => l.type === 'india_hub') || locations[0];
    setEditing(null);
    setForm({ ...EMPTY, opening_location_id: hub ? String(hub.id) : '', custom_fields: {} });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({ ...p, requires_serial: !!p.requires_serial, custom_fields: p.custom_fields || {} });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/products/${editing.id}`, form);
      } else {
        await api.post('/products', form);
      }
      setModalOpen(false);
      loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save product');
    }
  };

  const handleDownloadSampleCSV = () => {
    downloadCSV('sk_geo_drill_sample_products.csv', SAMPLE_CSV_ROWS);
  };

  const handleExportCSV = () => {
    if (!products.length) return;
    const rows = products.map((p, idx) => ({
      s_no: idx + 1,
      sku: p.sku,
      name: p.name,
      category: p.category,
      vehicle_model: p.vehicle_model || '',
      compatible_models: p.compatible_models || '',
      unit: p.unit,
      live_stock_qty: Number(p.total_stock_qty || 0),
      default_min_stock: p.default_min_stock,
      unit_cost: p.unit_cost,
      currency: p.currency,
      ...getCustomFieldExportObj(exportFields, p.custom_fields)
    }));
    downloadCSV('sk_geo_drill_products.csv', rows);
  };

  const handleExportPDF = () => {
    if (!products.length) return;
    downloadPDF({
      title: 'SK Geo Drill — Product Catalog',
      subtitle: `Generated on ${new Date().toLocaleDateString()} • Total Products: ${products.length}`,
      columns: [
        'S.No', 'SKU', 'Product Name', 'Category', 'Model / Compatible', 'Unit', 'Live Stock', 'Min', 'Base Cost',
        ...exportFields.map((f) => f.label)
      ],
      rows: products.map((p, idx) => [
        idx + 1,
        p.sku,
        p.name,
        p.category,
        p.vehicle_model || p.compatible_models || '—',
        p.unit,
        Number(p.total_stock_qty || 0),
        p.default_min_stock,
        `${p.currency} ${Number(p.unit_cost || 0).toLocaleString('en-IN')}`,
        ...exportFields.map((f) => formatCustomFieldValue(f, p.custom_fields))
      ]),
      filename: 'sk_geo_drill_products.pdf'
    });
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    setImportResult(null);
    if (!file) {
      setImportRows([]);
      return;
    }
    const reader = new FileReader();
    reader.onload = (evt) => {
      const parsed = parseCSV(evt.target?.result || '');
      setImportRows(parsed);
    };
    reader.readAsText(file);
  };

  const handleBulkImport = async () => {
    if (!importRows.length) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await api.post('/products/bulk-import', { items: importRows, mode: importMode });
      setImportResult(res.data);
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-blue-600" />
            Product Catalog (Vehicles & Spare Parts)
          </h1>
          <p className="text-xs text-slate-500">
            Showing <b>{products.length}</b> product(s). Manage vehicles, spare parts, bulk CSV imports & exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSampleCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
            title="Download sample CSV template"
          >
            <Download className="w-3.5 h-3.5" /> Sample CSV
          </button>
          <button
            type="button"
            onClick={() => { setImportRows([]); setImportResult(null); setImportOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
          >
            <Upload className="w-3.5 h-3.5" /> Bulk Import CSV
          </button>
          <button
            type="button"
            disabled={!products.length}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={!products.length}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
          <button
            type="button"
            onClick={() => setCatsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <Tag className="w-3.5 h-3.5" /> Categories
          </button>
          <button
            type="button"
            onClick={() => setUnitsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <Tag className="w-3.5 h-3.5" /> Units
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      {/* Category Quick Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilters((f) => ({ ...f, category: '' }))}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
            filters.category === '' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
          }`}
        >
          All Products
        </button>
        {categories.map((cat) => (
          <button
            key={cat.code}
            type="button"
            onClick={() => setFilters((f) => ({ ...f, category: cat.code }))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              filters.category === cat.code ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Multi-Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search SKU, Name, Model..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <select
          value={filters.vehicle_model}
          onChange={(e) => setFilters((f) => ({ ...f, vehicle_model: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Models</option>
          {allModels.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>

        <select
          value={filters.unit}
          onChange={(e) => setFilters((f) => ({ ...f, unit: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Units</option>
          {units.map((u) => (
            <option key={u.code} value={u.code}>{u.name}</option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setFilters({ category: '', search: '', vehicle_model: '', unit: '', requires_serial: '' })}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg"
        >
          <Filter className="w-3.5 h-3.5" /> Reset Filters
        </button>
      </div>

      {/* Product Table with S.No */}
      <BulkActionBar
        selectedCount={bulk.selectedCount}
        totalSelectable={bulk.selectableIds.length}
        allSelected={bulk.allSelected}
        onToggleAll={bulk.toggleAll}
        onClear={bulk.clearSelection}
        deleting={bulk.deleting}
        itemLabel="product"
        onDelete={() =>
          bulk.runBulkDelete({
            itemLabel: 'product',
            deleteOne: (id) => api.delete(`/products/${id}`),
            onAfter: loadAll
          })
        }
      />

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-3 py-3 text-center w-10">
                  <input
                    type="checkbox"
                    checked={bulk.allSelected}
                    onChange={bulk.toggleAll}
                    aria-label="Select all products"
                    className="rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="px-4 py-3 text-center w-14">S.No</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Product Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Model / Compatible</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-center">Live Stock</th>
                <th className="px-4 py-3 text-center">Default Min</th>
                <th className="px-4 py-3 text-right">Base Cost</th>
                {tableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={11 + tableFields.length} className="px-4 py-8 text-center text-slate-500">No products match the selected filters.</td>
                </tr>
              ) : (
                products.map((p, idx) => (
                  <tr key={p.id} className={bulk.isSelected(p.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={bulk.isSelected(p.id)}
                        onChange={() => bulk.toggleOne(p.id)}
                        aria-label={`Select ${p.name}`}
                        className="rounded border-slate-300 text-blue-600"
                      />
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-blue-700">{p.sku}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.category} /></td>
                    <td className="px-4 py-3 text-slate-600">{p.vehicle_model || p.compatible_models || '—'}</td>
                    <td className="px-4 py-3">{p.unit}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`font-bold ${Number(p.total_stock_qty || 0) > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {Number(p.total_stock_qty || 0)} {p.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">{p.default_min_stock}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(p.unit_cost, p.currency)}</td>
                    {tableFields.map((f) => (
                      <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, p.custom_fields)}</td>
                    ))}
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => openEdit(p)} title="Edit" className="p-1.5 rounded hover:bg-slate-100 text-slate-600">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Delete ${p.name}?`)) return;
                            try {
                              const res = await api.delete(`/products/${p.id}`);
                              if (res.data?.message) alert(res.data.message);
                              loadAll();
                            } catch (err) {
                              alert(err.response?.data?.message || 'Failed to delete product');
                            }
                          }}
                          title="Delete"
                          className="p-1.5 rounded hover:bg-rose-50 text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Product' : 'Add Product'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">SKU *</label>
              <input
                type="text"
                required
                disabled={!!editing}
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                placeholder="VEH-C200 or PRT-..."
              />
            </div>
            <ProductCategorySelect
              value={form.category}
              onChange={(cat) =>
                setForm((f) => ({
                  ...f,
                  category: cat,
                  unit: editing ? f.unit : (cat === 'vehicle' ? 'unit' : 'pcs'),
                  requires_serial: editing ? f.requires_serial : cat === 'vehicle'
                }))
              }
            />
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Model</label>
              <input
                type="text"
                value={form.vehicle_model || ''}
                onChange={(e) => setForm((f) => ({ ...f, vehicle_model: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Core 200 / Core 1200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Compatible Models (for Parts)</label>
              <input
                type="text"
                value={form.compatible_models || ''}
                onChange={(e) => setForm((f) => ({ ...f, compatible_models: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Core 200, Core 1200"
              />
            </div>
            <ProductUnitSelect
              value={form.unit}
              onChange={(val) => setForm((f) => ({ ...f, unit: val }))}
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Base Cost (INR)</label>
              <input
                type="number"
                value={form.unit_cost}
                onChange={(e) => setForm((f) => ({ ...f, unit_cost: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Min Stock</label>
              <input
                type="number"
                value={form.default_min_stock}
                onChange={(e) => setForm((f) => ({ ...f, default_min_stock: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {!editing ? (
              <div className="sm:col-span-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 mb-1">
                    Opening Stock Qty (Optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.opening_qty}
                    onChange={(e) => setForm((f) => ({ ...f, opening_qty: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-white"
                    placeholder="0 (fill now or later in Live Stock)"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 mb-1">Opening Stock Location</label>
                  <select
                    value={form.opening_location_id}
                    onChange={(e) => setForm((f) => ({ ...f, opening_location_id: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-white"
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>
                <p className="sm:col-span-2 text-[11px] text-emerald-800">
                  If you enter an Opening Qty here, it is added directly to <b>Live Stock</b>. If left blank or 0, you can add it later via <b>Live Stock → + Add Opening Stock</b> with zero mismatch.
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Current Live Stock across sites:{' '}
                  <b className="text-slate-900">{Number(editing.total_stock_qty || 0)} {editing.unit}</b>
                </span>
                <span className="text-[11px] text-slate-500">Use Live Stock → + Add Opening Stock / Adjust to change qty</span>
              </div>
            )}
          </div>
          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Save Product</button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Bulk Import Products (CSV)" maxWidth="max-w-3xl">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-600">
              Need the format? Download the template first, fill rows in Excel/CSV, then upload here.
            </span>
            <button
              type="button"
              onClick={handleDownloadSampleCSV}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Download className="w-3.5 h-3.5" /> Download Sample CSV
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Choose CSV File *</label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">If SKU Already Exists</label>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="upsert">Update existing SKU details</option>
                <option value="skip">Skip existing SKUs (add new only)</option>
              </select>
            </div>
          </div>

          {importRows.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Preview ({importRows.length} row(s) detected — showing up to 25):
              </div>
              <div className="max-h-56 overflow-auto border border-slate-200 rounded-lg">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">S.No</th>
                      <th className="px-2.5 py-2">SKU</th>
                      <th className="px-2.5 py-2">Name</th>
                      <th className="px-2.5 py-2">Category</th>
                      <th className="px-2.5 py-2">Model</th>
                      <th className="px-2.5 py-2">Unit</th>
                      <th className="px-2.5 py-2">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.slice(0, 25).map((r, i) => (
                      <tr key={i}>
                        <td className="px-2.5 py-1.5 text-slate-400">{i + 1}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-blue-700">{r.sku || '—'}</td>
                        <td className="px-2.5 py-1.5">{r.name || '—'}</td>
                        <td className="px-2.5 py-1.5">{r.category || 'part'}</td>
                        <td className="px-2.5 py-1.5">{r.vehicle_model || r.compatible_models || '—'}</td>
                        <td className="px-2.5 py-1.5">{r.unit || 'pcs'}</td>
                        <td className="px-2.5 py-1.5">{r.unit_cost || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importResult && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
              <div className="font-bold">{importResult.message}</div>
              {importResult.errors?.length > 0 && (
                <div className="text-rose-700 mt-1">
                  Warnings: {importResult.errors.join(' | ')}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setImportOpen(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Close</button>
            <button
              type="button"
              disabled={!importRows.length || importing}
              onClick={handleBulkImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {importing ? 'Importing...' : `Import ${importRows.length} Product(s)`}
            </button>
          </div>
        </div>
      </Modal>

      <ManageProductCategoriesModal
        open={catsModalOpen}
        onClose={() => setCatsModalOpen(false)}
        onChanged={loadAll}
      />
      <ManageProductUnitsModal
        open={unitsModalOpen}
        onClose={() => setUnitsModalOpen(false)}
        onChanged={loadAll}
      />
    </div>
  );
}
