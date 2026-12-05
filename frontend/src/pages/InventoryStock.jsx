import React, { useEffect, useState } from 'react';
import { Boxes, Search, SlidersHorizontal, Plus } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { formatINR } from '../utils/format';
import { useCustomFields, CustomFieldInputs, formatCustomFieldValue } from '../components/CustomFields';

export default function InventoryStock() {
  const { isWarehouseManager, user, refreshBadges } = useAuth();
  const { fields: customFields, tableFields } = useCustomFields('inventory_stock');
  const [stock, setStock] = useState([]);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [models, setModels] = useState([]);
  const [filters, setFilters] = useState({ location_id: '', category: '', vehicle_model: '', sku: '', product_name: '', low_stock_only: false, no_stock_only: false });
  const [loading, setLoading] = useState(true);
  const [adjustRow, setAdjustRow] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ qty_delta: 0, min_stock_level: '', remarks: '', custom_fields: {} });
  const [openAddStock, setOpenAddStock] = useState(false);
  const [openingForm, setOpeningForm] = useState({
    location_id: '',
    product_id: '',
    qty_delta: 1,
    min_stock_level: '',
    serials_text: '',
    remarks: 'Opening stock on hand',
    custom_fields: {}
  });

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, lRes, pRes, cRes] = await Promise.all([
        api.get('/inventory/stock', {
          params: {
            ...filters,
            low_stock_only: filters.low_stock_only ? 'true' : '',
            no_stock_only: filters.no_stock_only ? 'true' : ''
          }
        }),
        api.get('/settings/locations', { params: { active_only: 'true' } }),
        api.get('/products'),
        api.get('/products/categories')
      ]);
      setStock(sRes.data.stock || []);
      setLocations(lRes.data.locations || []);
      setProducts(pRes.data.products || []);
      setCategories(cRes.data.categories || []);
      setModels([...new Set((pRes.data.products || []).map((p) => p.vehicle_model).filter(Boolean))]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filters]);

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/adjust', {
        location_id: adjustRow.location_id,
        product_id: adjustRow.product_id,
        qty_delta: Number(adjustForm.qty_delta || 0),
        min_stock_level: adjustForm.min_stock_level,
        remarks: adjustForm.remarks,
        custom_fields: adjustForm.custom_fields
      });
      setAdjustRow(null);
      load();
      refreshBadges();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to adjust stock');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Boxes className="w-5 h-5 text-blue-600" />
            {isWarehouseManager ? 'My Warehouse Live Stock' : 'Live Stock (India Hub, Warehouses & Mining)'}
          </h1>
          <p className="text-xs text-slate-500">Available, In-Transit, Damaged quantities and Min Stock alert thresholds.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpeningForm({
              location_id: isWarehouseManager ? String(user.location_id) : String(locations[0]?.id || ''),
              product_id: '',
              qty_delta: 1,
              min_stock_level: '',
              serials_text: '',
              remarks: 'Opening stock on hand',
              custom_fields: {}
            });
            setOpenAddStock(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" /> Add Opening Stock
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search SKU / ID..."
            value={filters.sku}
            onChange={(e) => setFilters((f) => ({ ...f, sku: e.target.value }))}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search Product Name..."
            value={filters.product_name}
            onChange={(e) => setFilters((f) => ({ ...f, product_name: e.target.value }))}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        {!isWarehouseManager && (
          <select
            value={filters.location_id}
            onChange={(e) => setFilters((f) => ({ ...f, location_id: e.target.value }))}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          >
            <option value="">All Locations</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
        <select
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        >
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        <select
          value={filters.vehicle_model}
          onChange={(e) => setFilters((f) => ({ ...f, vehicle_model: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        >
          <option value="">All Models</option>
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer px-2">
          <input
            type="checkbox"
            checked={filters.low_stock_only}
            onChange={(e) => setFilters((f) => ({ ...f, low_stock_only: e.target.checked, no_stock_only: e.target.checked ? false : f.no_stock_only }))}
            className="rounded border-slate-300 text-blue-600"
          />
          Low Stock Only
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-rose-700 cursor-pointer px-2">
          <input
            type="checkbox"
            checked={filters.no_stock_only}
            onChange={(e) => setFilters((f) => ({ ...f, no_stock_only: e.target.checked, low_stock_only: e.target.checked ? false : f.low_stock_only }))}
            className="rounded border-slate-300 text-rose-600"
          />
          No Stock
        </label>
      </div>

      {/* Stock Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3 text-center w-14">S.No</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">SKU / ID</th>
                <th className="px-4 py-3">Product Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3 text-center">Available</th>
                <th className="px-4 py-3 text-center">In-Transit</th>
                <th className="px-4 py-3 text-center">Damaged</th>
                <th className="px-4 py-3 text-center">Min Level</th>
                <th className="px-4 py-3 text-right">Stock Value</th>
                {tableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={12 + tableFields.length} className="p-8 text-center text-slate-500">Loading stock...</td></tr>
              ) : stock.length === 0 ? (
                <tr><td colSpan={12 + tableFields.length} className="p-8 text-center text-slate-500">No inventory matching filters.</td></tr>
              ) : (
                stock.map((row, idx) => {
                  const isLow = Number(row.available_qty) < Number(row.min_stock_level);
                  return (
                    <tr key={`${row.location_id}-${row.product_id}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{row.location_name}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-blue-700 whitespace-nowrap">{row.sku}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{row.product_name}</td>
                      <td className="px-4 py-3"><StatusBadge status={row.category} /></td>
                      <td className="px-4 py-3 text-slate-600">{row.vehicle_model || row.compatible_models || '—'}</td>
                      <td className={`px-4 py-3 text-center font-bold ${isLow ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {row.available_qty} {row.unit}
                      </td>
                      <td className="px-4 py-3 text-center text-indigo-600 font-semibold">{row.in_transit_qty}</td>
                      <td className="px-4 py-3 text-center text-rose-500">{row.damaged_qty}</td>
                      <td className="px-4 py-3 text-center text-slate-600">{row.min_stock_level}</td>
                      <td className="px-4 py-3 text-right font-medium">{formatINR(row.available_qty * row.unit_cost)}</td>
                      {tableFields.map((f) => (
                        <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, row.custom_fields)}</td>
                      ))}
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustRow(row);
                            setAdjustForm({
                              qty_delta: 0,
                              min_stock_level: row.min_stock_level,
                              remarks: '',
                              custom_fields: row.custom_fields || {}
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 text-[11px] font-medium"
                        >
                          <SlidersHorizontal className="w-3 h-3" /> Adjust
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      <Modal open={!!adjustRow} onClose={() => setAdjustRow(null)} title="Adjust Stock / Min Threshold" maxWidth="max-w-md">
        {adjustRow && (
          <form onSubmit={handleAdjustSubmit} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-900">{adjustRow.product_name}</div>
              <div className="text-slate-500">{adjustRow.location_name} • Current Available: <b>{adjustRow.available_qty}</b></div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity Adjustment (+/-)</label>
              <input
                type="number"
                value={adjustForm.qty_delta}
                onChange={(e) => setAdjustForm((f) => ({ ...f, qty_delta: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. +2 or -1 (0 for threshold update only)"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Minimum Stock Alert Threshold</label>
              <input
                type="number"
                min="0"
                value={adjustForm.min_stock_level}
                onChange={(e) => setAdjustForm((f) => ({ ...f, min_stock_level: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
              <input
                type="text"
                value={adjustForm.remarks}
                onChange={(e) => setAdjustForm((f) => ({ ...f, remarks: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Reason for adjustment"
              />
            </div>
            <CustomFieldInputs
              fields={customFields}
              values={adjustForm.custom_fields}
              onChange={(cf) => setAdjustForm((prev) => ({ ...prev, custom_fields: cf }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjustRow(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg">Save Update</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add Opening / Existing On-Hand Stock Modal */}
      <Modal open={openAddStock} onClose={() => setOpenAddStock(false)} title="Add Existing / Opening Stock" maxWidth="max-w-lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const serials = openingForm.serials_text
                ? openingForm.serials_text.split(',').map((s) => s.trim()).filter(Boolean)
                : [];
              await api.post('/inventory/adjust', {
                location_id: isWarehouseManager ? user.location_id : openingForm.location_id,
                product_id: openingForm.product_id,
                qty_delta: Number(openingForm.qty_delta),
                min_stock_level: openingForm.min_stock_level,
                serial_numbers: serials,
                remarks: openingForm.remarks || 'Opening stock on hand',
                custom_fields: openingForm.custom_fields
              });
              setOpenAddStock(false);
              load();
              refreshBadges();
            } catch (err) {
              alert(err.response?.data?.message || 'Failed to add opening stock');
            }
          }}
          className="space-y-4"
        >
          <p className="text-xs text-slate-500">
            Already have stock physically on hand without a Purchase Order? Enter the current quantity for that location here.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isWarehouseManager && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Location *</label>
                <select
                  required
                  value={openingForm.location_id}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, location_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg"
                >
                  <option value="">Select Location</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
            )}
            <div className={isWarehouseManager ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product *</label>
              <select
                required
                value={openingForm.product_id}
                onChange={(e) => {
                  const p = products.find((x) => String(x.id) === String(e.target.value));
                  setOpeningForm((f) => ({
                    ...f,
                    product_id: e.target.value,
                    min_stock_level: p ? p.default_min_stock : f.min_stock_level
                  }));
                }}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              >
                <option value="">Select Product</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Quantity *</label>
              <input
                type="number"
                min="1"
                required
                value={openingForm.qty_delta}
                onChange={(e) => setOpeningForm((f) => ({ ...f, qty_delta: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Min Stock Alert</label>
              <input
                type="number"
                min="0"
                value={openingForm.min_stock_level}
                onChange={(e) => setOpeningForm((f) => ({ ...f, min_stock_level: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            {products.find((p) => String(p.id) === String(openingForm.product_id))?.requires_serial ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chassis / Rig Numbers <span className="font-normal text-slate-400">(comma separated, optional)</span>
                </label>
                <input
                  type="text"
                  value={openingForm.serials_text}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, serials_text: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg font-mono"
                  placeholder="e.g. C200-01, C200-02 (leave blank to auto-generate)"
                />
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
              <input
                type="text"
                value={openingForm.remarks}
                onChange={(e) => setOpeningForm((f) => ({ ...f, remarks: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
          </div>
          <CustomFieldInputs
            fields={customFields}
            values={openingForm.custom_fields}
            onChange={(cf) => setOpeningForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenAddStock(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Add to Stock</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
