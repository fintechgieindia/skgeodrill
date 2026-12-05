import React, { useEffect, useState } from 'react';
import { Truck, Plus, Search, Trash2, Edit2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { QuickProductModal, QuickLocationModal } from '../components/QuickAddModals';
import { useCustomFields, CustomFieldInputs, formatCustomFieldValue } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

export default function VehicleTracker() {
  const { isWarehouseManager, isOwner } = useAuth();
  const { fields: customFields, tableFields } = useCustomFields('vehicle_units');
  const [vehicles, setVehicles] = useState([]);
  const bulk = useBulkSelect(vehicles, { isSelectable: () => !isWarehouseManager });
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [filters, setFilters] = useState({ location_id: '', status: '', search: '' });
  const [openAdd, setOpenAdd] = useState(false);
  const [editingUnit, setEditingUnit] = useState(null);
  const [editForm, setEditForm] = useState({ chassis_no: '', engine_no: '', serial_no: '', notes: '', custom_fields: {} });
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [quickLocOpen, setQuickLocOpen] = useState(false);
  const [form, setForm] = useState({
    product_id: '', chassis_no: '', engine_no: '', serial_no: '', current_location_id: '', status: 'in_stock', notes: '', custom_fields: {}
  });

  const load = async () => {
    const [vRes, pRes, lRes] = await Promise.all([
      api.get('/inventory/vehicles', { params: filters }),
      api.get('/products', { params: { category: 'vehicle' } }),
      api.get('/settings/locations', { params: { active_only: 'true' } })
    ]);
    setVehicles(vRes.data.vehicles || []);
    setProducts(pRes.data.products || []);
    setLocations(lRes.data.locations || []);
  };

  useEffect(() => {
    load();
  }, [filters]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/vehicles', form);
      setOpenAdd(false);
      setForm({ product_id: '', chassis_no: '', engine_no: '', serial_no: '', current_location_id: '', status: 'in_stock', notes: '', custom_fields: {} });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to register vehicle unit');
    }
  };

  const handleStatusChange = async (id, status) => {
    try {
      await api.patch(`/inventory/vehicles/${id}`, { status });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update status');
    }
  };

  const openEditUnit = (v) => {
    setEditingUnit(v);
    setEditForm({
      chassis_no: v.chassis_no || '',
      engine_no: v.engine_no || '',
      serial_no: v.serial_no || '',
      notes: v.notes || '',
      custom_fields: v.custom_fields || {}
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/inventory/vehicles/${editingUnit.id}`, editForm);
      setEditingUnit(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update vehicle unit');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-blue-600" />
            Vehicle Unit Tracker (Chassis / Engine / Serial No)
          </h1>
          <p className="text-xs text-slate-500">Track individual Core 200 and Core 1200 units across India, 5 Warehouses & Mining Sites.</p>
        </div>
        {!isWarehouseManager && (
          <button
            type="button"
            onClick={() => setOpenAdd(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> Register Vehicle Unit
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search Chassis, Engine, Serial..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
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
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          <option value="in_stock">In Stock</option>
          <option value="in_transit">In Transit</option>
          <option value="deployed_mining">Deployed at Mining</option>
          <option value="maintenance">Maintenance</option>
          <option value="damaged">Damaged</option>
        </select>
      </div>

      {!isWarehouseManager && (
        <BulkActionBar
          selectedCount={bulk.selectedCount}
          totalSelectable={bulk.selectableIds.length}
          allSelected={bulk.allSelected}
          onToggleAll={bulk.toggleAll}
          onClear={bulk.clearSelection}
          deleting={bulk.deleting}
          itemLabel="vehicle"
          onDelete={() =>
            bulk.runBulkDelete({
              itemLabel: 'vehicle',
              deleteOne: (id) => api.delete(`/inventory/vehicles/${id}`),
              onAfter: load
            })
          }
        />
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                {!isWarehouseManager && (
                  <th className="px-3 py-3 text-center w-10">
                    <input
                      type="checkbox"
                      checked={bulk.allSelected}
                      onChange={bulk.toggleAll}
                      aria-label="Select all vehicles"
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </th>
                )}
                <th className="px-4 py-3 text-center w-14">S.No</th>
                <th className="px-4 py-3">Chassis / Rig No</th>
                <th className="px-4 py-3">Vehicle Model</th>
                <th className="px-4 py-3">Engine / Serial</th>
                <th className="px-4 py-3">Current Location</th>
                <th className="px-4 py-3">Status</th>
                {tableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vehicles.length === 0 ? (
                <tr>
                  <td colSpan={(isWarehouseManager ? 7 : 8) + tableFields.length} className="p-8 text-center text-slate-500">No vehicle units found.</td>
                </tr>
              ) : vehicles.map((v, idx) => (
                <tr key={v.id} className={bulk.isSelected(v.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                  {!isWarehouseManager && (
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={bulk.isSelected(v.id)}
                        onChange={() => bulk.toggleOne(v.id)}
                        aria-label={`Select ${v.chassis_no}`}
                        className="rounded border-slate-300 text-blue-600"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{v.chassis_no}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{v.product_name}</div>
                    <div className="text-[11px] text-slate-400">{v.vehicle_model}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>Eng: {v.engine_no || '—'}</div>
                    <div className="text-[11px] text-slate-400">SN: {v.serial_no || '—'}</div>
                  </td>
                  <td className="px-4 py-3 font-medium">{v.location_name}</td>
                  <td className="px-4 py-3"><StatusBadge status={v.status} /></td>
                  {tableFields.map((f) => (
                    <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, v.custom_fields)}</td>
                  ))}
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditUnit(v)}
                        title="Edit Chassis / Engine / Serial No"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 text-[11px] font-medium"
                      >
                        <Edit2 className="w-3 h-3" /> Edit
                      </button>
                      <select
                        value={v.status}
                        onChange={(e) => handleStatusChange(v.id, e.target.value)}
                        className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white"
                      >
                        <option value="in_stock">In Stock</option>
                        <option value="in_transit">In Transit</option>
                        <option value="deployed_mining">Deployed Mining</option>
                        <option value="maintenance">Maintenance</option>
                        <option value="damaged">Damaged</option>
                      </select>
                      {!isWarehouseManager && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Delete vehicle ${v.chassis_no}?`)) return;
                            try {
                              await api.delete(`/inventory/vehicles/${v.id}`);
                              load();
                            } catch (err) {
                              alert(err.response?.data?.message || 'Failed to delete vehicle unit');
                            }
                          }}
                          title="Delete"
                          className="p-1 rounded hover:bg-rose-50 text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!editingUnit} onClose={() => setEditingUnit(null)} title={`Edit Vehicle — ${editingUnit?.product_name || ''}`} maxWidth="max-w-md">
        {editingUnit && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chassis / Rig Number *</label>
              <input
                type="text"
                required
                value={editForm.chassis_no}
                onChange={(e) => setEditForm((f) => ({ ...f, chassis_no: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                placeholder="e.g. RIG-01 or C200-M1-001"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Engine Number</label>
                <input
                  type="text"
                  value={editForm.engine_no}
                  onChange={(e) => setEditForm((f) => ({ ...f, engine_no: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Serial Number</label>
                <input
                  type="text"
                  value={editForm.serial_no}
                  onChange={(e) => setEditForm((f) => ({ ...f, serial_no: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={editForm.notes}
                onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <CustomFieldInputs
              fields={customFields}
              values={editForm.custom_fields}
              onChange={(cf) => setEditForm((prev) => ({ ...prev, custom_fields: cf }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingUnit(null)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Save Changes</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title="Register Serialized Vehicle Unit">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Vehicle Product *</label>
                <button type="button" onClick={() => setQuickProdOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">+ New Model</button>
              </div>
              <select
                required
                value={form.product_id}
                onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="">Select Model</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Current Location *</label>
                {isOwner && (
                  <button type="button" onClick={() => setQuickLocOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">+ New Location</button>
                )}
              </div>
              <select
                required
                value={form.current_location_id}
                onChange={(e) => setForm((f) => ({ ...f, current_location_id: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="">Select Location</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chassis Number *</label>
              <input
                type="text"
                required
                value={form.chassis_no}
                onChange={(e) => setForm((f) => ({ ...f, chassis_no: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. C200-IND-004"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Engine Number</label>
              <input
                type="text"
                value={form.engine_no}
                onChange={(e) => setForm((f) => ({ ...f, engine_no: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpenAdd(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Save Vehicle</button>
          </div>
        </form>
      </Modal>

      <QuickProductModal
        open={quickProdOpen}
        onClose={() => setQuickProdOpen(false)}
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, product_id: String(id) }));
        }}
      />
      <QuickLocationModal
        open={quickLocOpen}
        onClose={() => setQuickLocOpen(false)}
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, current_location_id: String(id) }));
        }}
      />
    </div>
  );
}
