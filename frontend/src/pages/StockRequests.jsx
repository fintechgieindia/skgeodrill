import React, { useEffect, useState } from 'react';
import { ClipboardList, Plus, Check, X, Ship, Trash2, Edit2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { QuickLocationModal, QuickProductModal } from '../components/QuickAddModals';
import { formatDate } from '../utils/format';
import { useCustomFields, CustomFieldInputs, CustomFieldBadges } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

export default function StockRequests() {
  const { isWarehouseManager, isOwner, isIndiaManager, user, refreshBadges } = useAuth();
  const { fields: customFields, tableFields } = useCustomFields('stock_requests');
  const [requests, setRequests] = useState([]);
  const bulk = useBulkSelect(requests, {
    isSelectable: (req) =>
      req.status !== 'fulfilled' &&
      (!isWarehouseManager || Number(req.requesting_location_id) === Number(user?.location_id))
  });
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [editingReq, setEditingReq] = useState(null);
  const [quickLocOpen, setQuickLocOpen] = useState(false);
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [form, setForm] = useState({
    requesting_location_id: '',
    priority: 'normal',
    needed_by: '',
    notes: '',
    custom_fields: {},
    items: [{ product_id: '', requested_qty: 1 }]
  });
  const navigate = useNavigate();

  const load = async () => {
    const [rRes, lRes, pRes] = await Promise.all([
      api.get('/stock-requests'),
      api.get('/settings/locations', { params: { active_only: 'true' } }),
      api.get('/products')
    ]);
    setRequests(rRes.data.requests || []);
    setLocations(lRes.data.locations || []);
    setProducts(pRes.data.products || []);
    refreshBadges();
  };

  useEffect(() => {
    load();
  }, []);

  const emptyRequestForm = () => ({
    requesting_location_id: '',
    priority: 'normal',
    needed_by: '',
    notes: '',
    custom_fields: {},
    items: [{ product_id: '', requested_qty: 1 }]
  });

  const openNewModal = () => {
    setEditingReq(null);
    setForm(emptyRequestForm());
    setOpenCreate(true);
  };

  const openEditModal = (req) => {
    setEditingReq(req);
    setForm({
      requesting_location_id: String(req.requesting_location_id || ''),
      priority: req.priority || 'normal',
      needed_by: req.needed_by ? String(req.needed_by).slice(0, 10) : '',
      notes: req.notes || '',
      custom_fields: req.custom_fields || {},
      items: (req.items || []).length
        ? req.items.map((it) => ({ product_id: String(it.product_id), requested_qty: Number(it.requested_qty || 1) }))
        : [{ product_id: '', requested_qty: 1 }]
    });
    setOpenCreate(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        requesting_location_id: isWarehouseManager ? user.location_id : form.requesting_location_id
      };
      if (editingReq) {
        await api.put(`/stock-requests/${editingReq.id}`, payload);
      } else {
        await api.post('/stock-requests', payload);
      }
      setOpenCreate(false);
      setEditingReq(null);
      setForm(emptyRequestForm());
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit stock request');
    }
  };

  const handleReview = async (id, status) => {
    await api.patch(`/stock-requests/${id}/review`, { status });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-blue-600" />
            Stock Requests (Warehouse Indents)
          </h1>
          <p className="text-xs text-slate-500">Warehouses submit vehicle/spare-part requests to India Main Hub for approval & export.</p>
        </div>
        {isWarehouseManager && (
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> New Stock Request
          </button>
        )}
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        totalSelectable={bulk.selectableIds.length}
        allSelected={bulk.allSelected}
        onToggleAll={bulk.toggleAll}
        onClear={bulk.clearSelection}
        deleting={bulk.deleting}
        itemLabel="stock request"
        showSelectAllBar
        onDelete={() =>
          bulk.runBulkDelete({
            itemLabel: 'stock request',
            deleteOne: (id) => api.delete(`/stock-requests/${id}`),
            onAfter: load
          })
        }
      />

      <div className="space-y-3">
        {requests.map((req) => {
          const canDeleteReq =
            req.status !== 'fulfilled' &&
            (!isWarehouseManager || Number(req.requesting_location_id) === Number(user?.location_id));
          return (
          <div key={req.id} className={`bg-white rounded-xl border p-4 shadow-xs ${bulk.isSelected(req.id) ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  {canDeleteReq && (
                    <input
                      type="checkbox"
                      checked={bulk.isSelected(req.id)}
                      onChange={() => bulk.toggleOne(req.id)}
                      aria-label={`Select ${req.request_number}`}
                      className="rounded border-slate-300 text-blue-600"
                    />
                  )}
                  <span className="text-sm font-bold text-blue-700">{req.request_number}</span>
                  <StatusBadge status={req.status} />
                  <StatusBadge status={req.priority} />
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  From: <b className="text-slate-800">{req.requesting_location_name}</b> → Source: <b>{req.source_location_name}</b> • Needed by: {formatDate(req.needed_by)}
                </div>
                {req.notes && <div className="text-xs text-slate-600 mt-1 italic">"{req.notes}"</div>}
                <CustomFieldBadges fields={tableFields} values={req.custom_fields} />
              </div>

              <div className="flex items-center gap-2">
                {!isWarehouseManager && req.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleReview(req.id, 'approved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview(req.id, 'rejected')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </>
                )}
                {!isWarehouseManager && req.status === 'approved' && (
                  <button
                    type="button"
                    onClick={() => navigate('/transfers/exports', { state: { fromRequest: req } })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    <Ship className="w-3.5 h-3.5" /> Convert to Export
                  </button>
                )}
                {req.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => openEditModal(req)}
                    title="Edit Request"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                )}
                {req.status !== 'fulfilled' && (!isWarehouseManager || Number(req.requesting_location_id) === Number(user?.location_id)) && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Delete ${req.request_number}?`)) return;
                      try {
                        await api.delete(`/stock-requests/${req.id}`);
                        load();
                      } catch (err) {
                        alert(err.response?.data?.message || 'Failed to delete request');
                      }
                    }}
                    title="Delete Request"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 text-xs font-semibold hover:bg-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {(req.items || []).map((it) => (
                <span key={it.id} className="px-3 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <b>{it.product_name}</b> — {it.requested_qty} {it.unit}
                </span>
              ))}
            </div>
          </div>
          );
        })}
      </div>

      <Modal open={openCreate} onClose={() => { setOpenCreate(false); setEditingReq(null); }} title={editingReq ? `Edit Stock Request — ${editingReq.request_number}` : 'Submit Stock Request'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!isWarehouseManager && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Requesting Warehouse *</label>
                  {isOwner && (
                    <button type="button" onClick={() => setQuickLocOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">+ New Warehouse</button>
                  )}
                </div>
                <select
                  required
                  value={form.requesting_location_id}
                  onChange={(e) => setForm((f) => ({ ...f, requesting_location_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg"
                >
                  <option value="">Select Warehouse</option>
                  {locations.filter((l) => l.type === 'warehouse').map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              >
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Needed By</label>
              <input
                type="date"
                value={form.needed_by}
                onChange={(e) => setForm((f) => ({ ...f, needed_by: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">Requested Items *</label>
              <div className="flex items-center gap-3">
                {(isOwner || isIndiaManager) && (
                  <button type="button" onClick={() => setQuickProdOpen(true)} className="text-xs font-semibold text-emerald-600 hover:underline">+ New Product</button>
                )}
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, items: [...f.items, { product_id: '', requested_qty: 1 }] }))}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Add Item
                </button>
              </div>
            </div>
            {form.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <select
                  required
                  value={it.product_id}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm((f) => {
                      const next = [...f.items];
                      next[idx].product_id = v;
                      return { ...f, items: next };
                    });
                  }}
                  className="col-span-9 px-2.5 py-2 text-xs border rounded-lg"
                >
                  <option value="">Select Product</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                </select>
                <input
                  type="number"
                  min="1"
                  required
                  value={it.requested_qty}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm((f) => {
                      const next = [...f.items];
                      next[idx].requested_qty = v;
                      return { ...f, items: next };
                    });
                  }}
                  className="col-span-3 px-2.5 py-2 text-xs border rounded-lg"
                  placeholder="Qty"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>

          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setOpenCreate(false); setEditingReq(null); }} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">{editingReq ? 'Update Request' : 'Submit Request'}</button>
          </div>
        </form>
      </Modal>

      <QuickLocationModal
        open={quickLocOpen}
        onClose={() => setQuickLocOpen(false)}
        defaultType="warehouse"
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, requesting_location_id: String(id) }));
        }}
      />
      <QuickProductModal
        open={quickProdOpen}
        onClose={() => setQuickProdOpen(false)}
        onCreated={async () => { await load(); }}
      />
    </div>
  );
}
