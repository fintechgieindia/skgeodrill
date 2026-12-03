import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Ship, Pickaxe, ArrowLeftRight, Clock, Plus, CheckCircle2, Trash2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { QuickLocationModal, QuickProductModal } from '../components/QuickAddModals';
import { formatDate, formatDateTime, formatINR } from '../utils/format';

const VIEW_META = {
  india_to_warehouse: {
    title: 'India → Warehouse Exports',
    subtitle: 'Export Core 200, Core 1200 vehicles and spare parts from India Main Hub to your 5 global warehouses.',
    icon: Ship,
    buttonLabel: 'New Export Shipment'
  },
  india_to_mining: {
    title: 'India → Mining Areas (Direct Dispatch)',
    subtitle: 'Direct vehicle & parts dispatch from India Main Hub to active mining sites.',
    icon: Pickaxe,
    buttonLabel: 'New Mining Dispatch'
  },
  warehouse_to_warehouse: {
    title: 'Warehouse ↔ Warehouse Transfers',
    subtitle: 'Transfer spare parts or vehicles between your 5 warehouses with In-Transit tracking.',
    icon: ArrowLeftRight,
    buttonLabel: 'New WH-to-WH Transfer'
  },
  in_transit: {
    title: 'In-Transit & Incoming Shipments',
    subtitle: 'Track shipments currently on water/air/road and confirm receipt at destination.',
    icon: Clock,
    buttonLabel: null
  }
};

export default function TransfersPage({ mode }) {
  const meta = VIEW_META[mode] || VIEW_META.in_transit;
  const Icon = meta.icon;
  const { user, isWarehouseManager, isOwner, isIndiaManager, refreshBadges } = useAuth();
  const routeState = useLocation().state;

  const [transfers, setTransfers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [quickLocOpen, setQuickLocOpen] = useState(false);
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [receiveTransfer, setReceiveTransfer] = useState(null);
  const [receiveItems, setReceiveItems] = useState([]);

  const [form, setForm] = useState({
    from_location_id: '',
    to_location_id: '',
    expected_arrival_date: '',
    transport_mode: mode === 'warehouse_to_warehouse' ? 'air' : 'sea',
    tracking_number: '',
    container_or_awb: '',
    request_id: '',
    notes: '',
    items: [{ product_id: '', sent_qty: 1 }]
  });

  const load = async () => {
    const params = mode === 'in_transit' ? {} : { transfer_type: mode };
    const [trRes, locRes, prodRes] = await Promise.all([
      api.get('/transfers', { params }),
      api.get('/settings/locations', { params: { active_only: 'true' } }),
      api.get('/products')
    ]);
    let list = trRes.data.transfers || [];
    if (mode === 'in_transit') {
      list = list.filter((t) => ['in_transit', 'pending_approval'].includes(t.status));
    }
    setTransfers(list);
    setLocations(locRes.data.locations || []);
    setProducts(prodRes.data.products || []);
    refreshBadges();
  };

  useEffect(() => {
    load();
  }, [mode]);

  // Pre-fill modal if redirected from approved Stock Request
  useEffect(() => {
    if (routeState?.fromRequest && mode === 'india_to_warehouse') {
      const req = routeState.fromRequest;
      setForm((f) => ({
        ...f,
        from_location_id: String(req.target_source_location_id || ''),
        to_location_id: String(req.requesting_location_id || ''),
        request_id: String(req.id),
        notes: `Fulfilling ${req.request_number}`,
        items: (req.items || []).map((it) => ({ product_id: String(it.product_id), sent_qty: it.requested_qty }))
      }));
      setOpenCreate(true);
    }
  }, [routeState, mode]);

  const indiaHub = locations.find((l) => l.type === 'india_hub');
  const warehouses = locations.filter((l) => l.type === 'warehouse');
  const miningAreas = locations.filter((l) => l.type === 'mining_area');

  const openNewModal = () => {
    setForm({
      from_location_id: mode === 'warehouse_to_warehouse'
        ? (isWarehouseManager ? String(user.location_id) : String(warehouses[0]?.id || ''))
        : String(indiaHub?.id || ''),
      to_location_id: '',
      expected_arrival_date: '',
      transport_mode: mode === 'warehouse_to_warehouse' ? 'air' : 'sea',
      tracking_number: '',
      container_or_awb: '',
      request_id: '',
      notes: '',
      items: [{ product_id: '', sent_qty: 1 }]
    });
    setOpenCreate(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/transfers', {
        ...form,
        transfer_type: mode === 'in_transit' ? 'india_to_warehouse' : mode
      });
      setOpenCreate(false);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create dispatch');
    }
  };

  const handleApprove = async (id) => {
    try {
      await api.patch(`/transfers/${id}/approve`);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Approval failed');
    }
  };

  const openReceiveModal = (tr) => {
    setReceiveTransfer(tr);
    setReceiveItems(
      (tr.items || []).map((it) => ({
        transfer_item_id: it.id,
        product_name: it.product_name,
        sent_qty: it.sent_qty,
        received_qty: it.sent_qty,
        damaged_qty: 0
      }))
    );
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/transfers/${receiveTransfer.id}/receive`, { items: receiveItems });
      setReceiveTransfer(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to confirm receipt');
    }
  };

  const canConfirmReceipt = (tr) => {
    if (tr.status !== 'in_transit') return false;
    if (isWarehouseManager) return Number(tr.to_location_id) === Number(user.location_id);
    return isOwner || isIndiaManager;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Icon className="w-5 h-5 text-blue-600" />
            {meta.title}
          </h1>
          <p className="text-xs text-slate-500">{meta.subtitle}</p>
        </div>

        {meta.buttonLabel && (
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> {meta.buttonLabel}
          </button>
        )}
      </div>

      <div className="space-y-4">
        {transfers.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No shipments found in this view.
          </div>
        ) : (
          transfers.map((tr) => (
            <div key={tr.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-blue-700">{tr.transfer_number}</span>
                    <StatusBadge status={tr.status} />
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] uppercase font-medium">
                      {tr.transport_mode}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    <b>{tr.from_location_name}</b> → <b>{tr.to_location_name}</b>
                    {' • '}Dispatched: {formatDate(tr.dispatch_date)}
                    {tr.expected_arrival_date && ` • ETA: ${formatDate(tr.expected_arrival_date)}`}
                    {tr.received_date && (
                      <span className="text-emerald-700 font-semibold">
                        {' • '}Received: {formatDateTime(tr.received_date)}
                      </span>
                    )}
                    {tr.tracking_number && ` • Tracking: ${tr.tracking_number}`}
                  </div>
                  {tr.notes && <div className="text-[11px] text-slate-500 mt-1">{tr.notes}</div>}
                </div>

                <div className="flex items-center gap-3">
                  {Number(tr.total_expense_inr) > 0 && (
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400 uppercase">Logistics Expense</div>
                      <div className="text-xs font-bold text-slate-800">{formatINR(tr.total_expense_inr)}</div>
                    </div>
                  )}

                  {tr.status === 'pending_approval' && (isOwner || isIndiaManager) && (
                    <button
                      type="button"
                      onClick={() => handleApprove(tr.id)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                    >
                      Approve & Dispatch
                    </button>
                  )}

                  {canConfirmReceipt(tr) && (
                    <button
                      type="button"
                      onClick={() => openReceiveModal(tr)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Received
                    </button>
                  )}

                  {['in_transit', 'pending_approval'].includes(tr.status) && (isOwner || isIndiaManager) && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`Cancel ${tr.transfer_number} and restore stock to source?`)) return;
                        try {
                          await api.post(`/transfers/${tr.id}/cancel`);
                          load();
                        } catch (err) {
                          alert(err.response?.data?.message || 'Failed to cancel shipment');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100"
                    >
                      Cancel
                    </button>
                  )}

                  {['draft', 'cancelled', 'pending_approval'].includes(tr.status) && (isOwner || isIndiaManager) && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`Delete ${tr.transfer_number}?`)) return;
                        try {
                          await api.delete(`/transfers/${tr.id}`);
                          load();
                        } catch (err) {
                          alert(err.response?.data?.message || 'Failed to delete transfer');
                        }
                      }}
                      title="Delete Transfer"
                      className="p-1.5 rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-center">Sent Qty</th>
                      <th className="px-3 py-2 text-center">Received Qty</th>
                      <th className="px-3 py-2 text-center">Damaged</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(tr.items || []).map((it) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium">{it.product_name} <span className="text-slate-400">({it.sku})</span></td>
                        <td className="px-3 py-2 text-center font-semibold">{it.sent_qty} {it.unit}</td>
                        <td className="px-3 py-2 text-center text-emerald-700 font-semibold">{it.received_qty}</td>
                        <td className="px-3 py-2 text-center text-rose-600">{it.damaged_qty || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Transfer Modal */}
      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title={meta.buttonLabel || 'Create Shipment'}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">From Location *</label>
              <select
                required
                disabled={isWarehouseManager || mode !== 'warehouse_to_warehouse'}
                value={form.from_location_id}
                onChange={(e) => setForm((f) => ({ ...f, from_location_id: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg disabled:bg-slate-100"
              >
                <option value="">Select Source</option>
                {(mode === 'warehouse_to_warehouse' ? warehouses : [indiaHub].filter(Boolean)).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">To Destination *</label>
                {isOwner && (
                  <button type="button" onClick={() => setQuickLocOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">
                    + New {mode === 'india_to_mining' ? 'Mining Site' : 'Warehouse'}
                  </button>
                )}
              </div>
              <select
                required
                value={form.to_location_id}
                onChange={(e) => setForm((f) => ({ ...f, to_location_id: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              >
                <option value="">Select Destination</option>
                {(mode === 'india_to_mining' ? miningAreas : warehouses)
                  .filter((l) => String(l.id) !== String(form.from_location_id))
                  .map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transport Mode</label>
              <input
                list="transport-modes"
                value={form.transport_mode}
                onChange={(e) => setForm((f) => ({ ...f, transport_mode: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
                placeholder="sea / air / road / custom"
              />
              <datalist id="transport-modes">
                <option value="sea">Sea Freight</option>
                <option value="air">Air Cargo</option>
                <option value="road">Road Transport</option>
                <option value="rail">Rail</option>
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Arrival</label>
              <input
                type="date"
                value={form.expected_arrival_date}
                onChange={(e) => setForm((f) => ({ ...f, expected_arrival_date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tracking / BL / AWB No</label>
              <input
                type="text"
                value={form.tracking_number}
                onChange={(e) => setForm((f) => ({ ...f, tracking_number: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Container / Reference</label>
              <input
                type="text"
                value={form.container_or_awb}
                onChange={(e) => setForm((f) => ({ ...f, container_or_awb: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">Items to Dispatch *</label>
              <div className="flex items-center gap-3">
                {(isOwner || isIndiaManager) && (
                  <button type="button" onClick={() => setQuickProdOpen(true)} className="text-xs font-semibold text-emerald-600 hover:underline">+ New Product</button>
                )}
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, items: [...f.items, { product_id: '', sent_qty: 1 }] }))}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Add Item
                </button>
              </div>
            </div>
            {form.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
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
                  className="col-span-8 px-2.5 py-2 text-xs border rounded-lg"
                >
                  <option value="">Select Vehicle or Part</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                </select>
                <input
                  type="number"
                  min="1"
                  required
                  value={it.sent_qty}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm((f) => {
                      const next = [...f.items];
                      next[idx].sent_qty = v;
                      return { ...f, items: next };
                    });
                  }}
                  className="col-span-3 px-2.5 py-2 text-xs border rounded-lg"
                  placeholder="Qty"
                />
                {form.items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}
                    className="col-span-1 p-1.5 text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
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

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpenCreate(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Dispatch Shipment</button>
          </div>
        </form>
      </Modal>

      {/* Confirm Receipt Modal */}
      <Modal open={!!receiveTransfer} onClose={() => setReceiveTransfer(null)} title={`Confirm Receipt — ${receiveTransfer?.transfer_number}`}>
        <form onSubmit={handleReceive} className="space-y-4">
          <p className="text-xs text-slate-500">
            Verify received & damaged quantities at <b>{receiveTransfer?.to_location_name}</b>.
          </p>
          {receiveItems.map((it, idx) => (
            <div key={it.transfer_item_id} className="p-3 rounded-lg border border-slate-200 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-bold">{it.product_name}</span>
                <span>Sent: <b>{it.sent_qty}</b></span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Good Received Qty</label>
                  <input
                    type="number"
                    min="0"
                    max={it.sent_qty}
                    value={it.received_qty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setReceiveItems((prev) => prev.map((x, i) => (i === idx ? { ...x, received_qty: val } : x)));
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Damaged / Shortfall</label>
                  <input
                    type="number"
                    min="0"
                    max={it.sent_qty}
                    value={it.damaged_qty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setReceiveItems((prev) => prev.map((x, i) => (i === idx ? { ...x, damaged_qty: val } : x)));
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border rounded"
                  />
                </div>
              </div>
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReceiveTransfer(null)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg">Confirm & Add to Stock</button>
          </div>
        </form>
      </Modal>

      <QuickLocationModal
        open={quickLocOpen}
        onClose={() => setQuickLocOpen(false)}
        defaultType={mode === 'india_to_mining' ? 'mining_area' : 'warehouse'}
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, to_location_id: String(id) }));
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
