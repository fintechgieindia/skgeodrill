import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Ship, Pickaxe, ArrowLeftRight, Clock, Plus, CheckCircle2, Trash2, Truck, Edit2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { QuickLocationModal, QuickProductModal, TransportModeSelect } from '../components/QuickAddModals';
import { formatDate, formatDateTime, formatINR } from '../utils/format';
import { useCustomFields, CustomFieldInputs, CustomFieldBadges } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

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
  const { fields: customFields, tableFields } = useCustomFields('transfers');
  const routeState = useLocation().state;

  const [transfers, setTransfers] = useState([]);
  const bulk = useBulkSelect(transfers, {
    isSelectable: (tr) =>
      ['draft', 'cancelled', 'pending_approval', 'approved'].includes(tr.status) &&
      (isOwner || isIndiaManager)
  });
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockRows, setStockRows] = useState([]);
  const [vehicleUnits, setVehicleUnits] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [quickLocOpen, setQuickLocOpen] = useState(false);
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [receiveTransfer, setReceiveTransfer] = useState(null);
  const [receiveItems, setReceiveItems] = useState([]);
  const [editTransfer, setEditTransfer] = useState(null);
  const [editTransferForm, setEditTransferForm] = useState({
    expected_arrival_date: '',
    transport_mode: 'sea',
    tracking_number: '',
    container_or_awb: '',
    notes: '',
    custom_fields: {}
  });

  const [form, setForm] = useState({
    from_location_id: '',
    to_location_id: '',
    expected_arrival_date: '',
    transport_mode: mode === 'warehouse_to_warehouse' ? 'air' : 'sea',
    tracking_number: '',
    container_or_awb: '',
    request_id: '',
    target_vehicle_key: '',
    notes: '',
    custom_fields: {},
    items: [{ product_id: '', sent_qty: 1 }]
  });

  const load = async () => {
    const params = mode === 'in_transit' ? {} : { transfer_type: mode };
    const [trRes, locRes, prodRes, stockRes, vehRes] = await Promise.all([
      api.get('/transfers', { params }),
      api.get('/settings/locations', { params: { active_only: 'true' } }),
      api.get('/products'),
      api.get('/inventory/stock'),
      api.get('/inventory/vehicles')
    ]);
    let list = trRes.data.transfers || [];
    if (mode === 'in_transit') {
      list = list.filter((t) => ['in_transit', 'pending_approval', 'approved'].includes(t.status));
    }
    setTransfers(list);
    setLocations(locRes.data.locations || []);
    setProducts(prodRes.data.products || []);
    setStockRows(stockRes.data.stock || []);
    setVehicleUnits(vehRes.data.vehicles || []);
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

  const miningTargetVehicles = (() => {
    if (mode !== 'india_to_mining' || !form.to_location_id) return [];
    const siteVehicleStock = stockRows.filter(
      (s) =>
        String(s.location_id) === String(form.to_location_id) &&
        s.category === 'vehicle' &&
        Number(s.available_qty) > 0
    );
    const activeQtyByProd = new Map(
      siteVehicleStock.map((s) => [String(s.product_id), Number(s.available_qty)])
    );

    // Show vehicles physically at the destination site with their Chassis & Serial numbers
    const customUnits = vehicleUnits
      .filter(
        (v) =>
          String(v.current_location_id) === String(form.to_location_id) &&
          !['damaged', 'in_transit'].includes(v.status) &&
          activeQtyByProd.has(String(v.product_id)) &&
          !String(v.chassis_no || '').includes('-OPEN-')
      )
      .map((v) => ({
        key: `unit:${v.id}`,
        product_id: v.product_id,
        vehicle_model: v.vehicle_model || '',
        label: `Chassis: ${v.chassis_no}${v.serial_no ? ` | SN: ${v.serial_no}` : ''} — ${v.product_name}${v.vehicle_model ? ` (${v.vehicle_model})` : ''}`
      }));

    const customProductIds = new Set(customUnits.map((u) => String(u.product_id)));
    const groupedProducts = siteVehicleStock
      .filter((s) => !customProductIds.has(String(s.product_id)))
      .map((s) => ({
        key: `prod:${s.product_id}`,
        product_id: s.product_id,
        vehicle_model: s.vehicle_model || '',
        label: `${s.product_name} (${s.sku}) — On Site: ${s.available_qty}`
      }));

    return [...customUnits, ...groupedProducts];
  })();

  const selectedTargetVehicle = miningTargetVehicles.find((v) => v.key === form.target_vehicle_key) || null;

  const isCompatibleWithTarget = (item) => {
    const model = selectedTargetVehicle?.vehicle_model?.trim().toLowerCase();
    if (!model) return false;
    const hay = `${item.vehicle_model || ''} ${item.compatible_models || ''}`.toLowerCase();
    return hay.includes(model);
  };

  const sourceStockItems = stockRows
    .filter((s) => String(s.location_id) === String(form.from_location_id) && Number(s.available_qty) > 0)
    .map((s) => ({
      product_id: s.product_id,
      product_name: s.product_name,
      sku: s.sku,
      category: s.category,
      requires_serial: Boolean(s.requires_serial),
      vehicle_model: s.vehicle_model,
      compatible_models: s.compatible_models,
      available_qty: Number(s.available_qty),
      unit: s.unit
    }));

  const getRowProductOptions = (currentProductId) => {
    let base = [...sourceStockItems];
    if (currentProductId && !base.some((s) => String(s.product_id) === String(currentProductId))) {
      const fallback = products.find((p) => String(p.id) === String(currentProductId));
      if (fallback) {
        base.push({
          product_id: fallback.id,
          product_name: fallback.name,
          sku: fallback.sku,
          category: fallback.category,
          vehicle_model: fallback.vehicle_model,
          compatible_models: fallback.compatible_models,
          available_qty: 0,
          unit: fallback.unit
        });
      }
    }
    if (selectedTargetVehicle?.vehicle_model) {
      base.sort((a, b) => Number(isCompatibleWithTarget(b)) - Number(isCompatibleWithTarget(a)));
    }
    return base;
  };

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
      target_vehicle_key: '',
      notes: '',
      custom_fields: {},
      items: [{ product_id: '', sent_qty: 1 }]
    });
    setOpenCreate(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      let target_vehicle_unit_id = null;
      let target_vehicle_product_id = null;
      if (form.target_vehicle_key?.startsWith('unit:')) {
        target_vehicle_unit_id = Number(form.target_vehicle_key.slice(5));
      } else if (form.target_vehicle_key?.startsWith('prod:')) {
        target_vehicle_product_id = Number(form.target_vehicle_key.slice(5));
      }
      await api.post('/transfers', {
        ...form,
        target_vehicle_unit_id,
        target_vehicle_product_id,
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

  const handleDispatch = async (id) => {
    try {
      await api.patch(`/transfers/${id}/dispatch`);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Dispatch failed');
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

  const openEditTransferModal = (tr) => {
    setEditTransfer(tr);
    setEditTransferForm({
      expected_arrival_date: tr.expected_arrival_date ? String(tr.expected_arrival_date).slice(0, 10) : '',
      transport_mode: tr.transport_mode || 'sea',
      tracking_number: tr.tracking_number || '',
      container_or_awb: tr.container_or_awb || '',
      notes: tr.notes || '',
      custom_fields: tr.custom_fields || {}
    });
  };

  const handleSaveEditTransfer = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/transfers/${editTransfer.id}`, editTransferForm);
      setEditTransfer(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update shipment');
    }
  };

  const canDispatchApproved = (tr) => {
    if (tr.status !== 'approved' || isOwner) return false;
    return Number(tr.from_location_id) === Number(user?.location_id);
  };

  const canConfirmReceipt = (tr) => {
    if (tr.status !== 'in_transit' || isOwner) return false;
    if (isWarehouseManager) return Number(tr.to_location_id) === Number(user?.location_id);
    return Number(tr.to_location_id) === Number(user?.location_id) || (isIndiaManager && tr.transfer_type === 'india_to_mining');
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

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        totalSelectable={bulk.selectableIds.length}
        allSelected={bulk.allSelected}
        onToggleAll={bulk.toggleAll}
        onClear={bulk.clearSelection}
        deleting={bulk.deleting}
        itemLabel="shipment"
        showSelectAllBar
        onDelete={() =>
          bulk.runBulkDelete({
            itemLabel: 'shipment',
            deleteOne: (id) => api.delete(`/transfers/${id}`),
            onAfter: load
          })
        }
      />

      <div className="space-y-4">
        {transfers.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No shipments found in this view.
          </div>
        ) : (
          transfers.map((tr) => {
            const canDeleteTr =
              ['draft', 'cancelled', 'pending_approval', 'approved'].includes(tr.status) &&
              (isOwner || isIndiaManager);
            return (
            <div key={tr.id} className={`bg-white rounded-xl border p-5 shadow-xs ${bulk.isSelected(tr.id) ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canDeleteTr && (
                      <input
                        type="checkbox"
                        checked={bulk.isSelected(tr.id)}
                        onChange={() => bulk.toggleOne(tr.id)}
                        aria-label={`Select ${tr.transfer_number}`}
                        className="rounded border-slate-300 text-blue-600"
                      />
                    )}
                    <span className="text-sm font-bold text-blue-700">{tr.transfer_number}</span>
                    <StatusBadge status={tr.status} />
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] uppercase font-medium">
                      {tr.transport_mode}
                    </span>
                    {tr.target_vehicle_name && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-semibold">
                        <Truck className="w-3 h-3" />
                        For Vehicle: {tr.target_vehicle_name}
                        {tr.target_vehicle_chassis ? ` | Chassis: ${tr.target_vehicle_chassis}` : ''}
                        {tr.target_vehicle_serial ? ` | SN: ${tr.target_vehicle_serial}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    <b>{tr.from_location_name}</b> → <b>{tr.to_location_name}</b>
                    {' • '}{['pending_approval', 'approved'].includes(tr.status) ? 'Requested' : 'Dispatched'}: {formatDate(tr.dispatch_date)}
                    {tr.expected_arrival_date && ` • ETA: ${formatDate(tr.expected_arrival_date)}`}
                    {tr.received_date && (
                      <span className="text-emerald-700 font-semibold">
                        {' • '}Received: {formatDateTime(tr.received_date)}
                      </span>
                    )}
                    {tr.tracking_number && ` • Tracking: ${tr.tracking_number}`}
                  </div>
                  {tr.notes && <div className="text-[11px] text-slate-500 mt-1">{tr.notes}</div>}
                  <CustomFieldBadges fields={tableFields} values={tr.custom_fields} />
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
                      Approve
                    </button>
                  )}

                  {canDispatchApproved(tr) && (
                    <button
                      type="button"
                      onClick={() => handleDispatch(tr.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      <Ship className="w-3.5 h-3.5" /> Mark In-Transit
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

                  {['in_transit', 'pending_approval', 'approved'].includes(tr.status) && (isOwner || isIndiaManager) && (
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

                  {tr.status !== 'cancelled' && (!isWarehouseManager || Number(tr.from_location_id) === Number(user?.location_id)) && (
                    <button
                      type="button"
                      onClick={() => openEditTransferModal(tr)}
                      title="Edit Shipment Details & Custom Fields"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}

                  {['draft', 'cancelled', 'pending_approval', 'approved'].includes(tr.status) && (isOwner || isIndiaManager) && (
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
                        <td className="px-3 py-2 font-medium">
                          <div>{it.product_name} <span className="text-slate-400">({it.sku})</span></div>
                          {Array.isArray(it.serial_numbers) && it.serial_numbers.length > 0 && (
                            <div className="text-[11px] font-mono text-blue-700 mt-0.5">
                              Chassis: {it.serial_numbers.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold">{it.sent_qty} {it.unit}</td>
                        <td className="px-3 py-2 text-center text-emerald-700 font-semibold">{it.received_qty}</td>
                        <td className="px-3 py-2 text-center text-rose-600">{it.damaged_qty || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            );
          })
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
                onChange={(e) => {
                  const nextFromId = e.target.value;
                  setForm((f) => ({
                    ...f,
                    from_location_id: nextFromId,
                    to_location_id: String(f.to_location_id) === String(nextFromId) ? '' : f.to_location_id,
                    items: [{ product_id: '', sent_qty: 1 }]
                  }));
                }}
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
                onChange={(e) => setForm((f) => ({ ...f, to_location_id: e.target.value, target_vehicle_key: '' }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              >
                <option value="">Select Destination</option>
                {(mode === 'india_to_mining' ? miningAreas : warehouses)
                  .filter((l) => String(l.id) !== String(form.from_location_id))
                  .map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>

            {mode === 'india_to_mining' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  For Vehicle at Mining Site <span className="font-normal text-slate-400">(Optional — track spare parts sent for a specific vehicle)</span>
                </label>
                <select
                  disabled={!form.to_location_id}
                  value={form.target_vehicle_key}
                  onChange={(e) => setForm((f) => ({ ...f, target_vehicle_key: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg disabled:bg-slate-100"
                >
                  <option value="">
                    {!form.to_location_id
                      ? 'Select Mining Site first'
                      : miningTargetVehicles.length === 0
                        ? 'General Mining Stock / Sending New Vehicle (no vehicles at site yet)'
                        : 'General Mining Stock (not tied to a single vehicle)'}
                  </option>
                  {miningTargetVehicles.map((v) => (
                    <option key={v.key} value={v.key}>{v.label}</option>
                  ))}
                </select>
              </div>
            )}

            <TransportModeSelect
              value={form.transport_mode}
              onChange={(val) => setForm((f) => ({ ...f, transport_mode: val }))}
            />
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
            {form.from_location_id && sourceStockItems.length === 0 && (
              <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                No products with available stock (&gt; 0) at this source location.
              </div>
            )}
            {form.items.map((it, idx) => {
              const rowOptions = getRowProductOptions(it.product_id);
              const selectedOpt = rowOptions.find((o) => String(o.product_id) === String(it.product_id));
              const availableSerials = selectedOpt?.requires_serial
                ? vehicleUnits.filter(
                    (v) =>
                      String(v.current_location_id) === String(form.from_location_id) &&
                      String(v.product_id) === String(it.product_id) &&
                      v.status === 'in_stock'
                  )
                : [];
              const pickedSerials = Array.isArray(it.serial_numbers) ? it.serial_numbers : [];
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      required
                      value={it.product_id}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((f) => {
                          const next = [...f.items];
                          next[idx] = { ...next[idx], product_id: v, serial_numbers: [] };
                          return { ...f, items: next };
                        });
                      }}
                      className="col-span-8 px-2.5 py-2 text-xs border rounded-lg"
                    >
                      <option value="">
                        {!form.from_location_id
                          ? 'Select Source Location First'
                          : sourceStockItems.length === 0
                            ? 'No available stock at selected source'
                            : 'Select Available Product'}
                      </option>
                      {rowOptions.map((opt) => (
                        <option key={opt.product_id} value={opt.product_id}>
                          {isCompatibleWithTarget(opt) ? '✓ ' : ''}{opt.product_name} ({opt.sku}) — Avail: {opt.available_qty} {opt.unit}{isCompatibleWithTarget(opt) ? ' [Fits Vehicle]' : ''}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      max={selectedOpt && selectedOpt.available_qty > 0 ? selectedOpt.available_qty : undefined}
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
                  {availableSerials.length > 0 && (
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-600">
                        Select Specific Chassis No to Dispatch <span className="font-normal text-slate-400">(optional — {pickedSerials.length} selected)</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {availableSerials.map((vu) => {
                          const active = pickedSerials.includes(vu.chassis_no);
                          return (
                            <button
                              key={vu.id}
                              type="button"
                              onClick={() => {
                                setForm((f) => {
                                  const next = [...f.items];
                                  const curr = Array.isArray(next[idx].serial_numbers) ? next[idx].serial_numbers : [];
                                  const updated = active
                                    ? curr.filter((c) => c !== vu.chassis_no)
                                    : [...curr, vu.chassis_no];
                                  next[idx] = {
                                    ...next[idx],
                                    serial_numbers: updated,
                                    sent_qty: updated.length > 0 ? updated.length : next[idx].sent_qty
                                  };
                                  return { ...f, items: next };
                                });
                              }}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono border transition ${
                                active
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {vu.chassis_no}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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

      {/* Edit Shipment Details & Custom Fields Modal */}
      <Modal open={!!editTransfer} onClose={() => setEditTransfer(null)} title={`Edit Shipment — ${editTransfer?.transfer_number || ''}`}>
        <form onSubmit={handleSaveEditTransfer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TransportModeSelect
              value={editTransferForm.transport_mode}
              onChange={(val) => setEditTransferForm((f) => ({ ...f, transport_mode: val }))}
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Arrival</label>
              <input
                type="date"
                value={editTransferForm.expected_arrival_date}
                onChange={(e) => setEditTransferForm((f) => ({ ...f, expected_arrival_date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tracking / BL / AWB No</label>
              <input
                type="text"
                value={editTransferForm.tracking_number}
                onChange={(e) => setEditTransferForm((f) => ({ ...f, tracking_number: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Container / Reference</label>
              <input
                type="text"
                value={editTransferForm.container_or_awb}
                onChange={(e) => setEditTransferForm((f) => ({ ...f, container_or_awb: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={editTransferForm.notes}
              onChange={(e) => setEditTransferForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <CustomFieldInputs
            fields={customFields}
            values={editTransferForm.custom_fields}
            onChange={(cf) => setEditTransferForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTransfer(null)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Update Shipment</button>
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
