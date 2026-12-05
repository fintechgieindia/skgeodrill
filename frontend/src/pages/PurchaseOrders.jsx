import React, { useEffect, useMemo, useState } from 'react';
import { ShoppingCart, Plus, CheckCircle2, Trash2, FileText, FileSpreadsheet, Download, Pencil, Search, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { QuickSupplierModal, QuickProductModal, GstRateSelect } from '../components/QuickAddModals';
import { formatCurrency, formatDate, formatDateTime, downloadCSV, downloadPDF, downloadPOInvoicePDF } from '../utils/format';
import { useCustomFields, CustomFieldInputs, CustomFieldBadges, formatCustomFieldValue, getCustomFieldExportObj } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

const createEmptyForm = () => ({
  supplier_id: '',
  expected_date: '',
  status: 'ordered',
  gst_percent: '18',
  notes: '',
  custom_fields: {},
  items: [{ product_id: '', ordered_qty: 1, unit_cost: 0, gst_percent: '18' }]
});

function getItemAmounts(it) {
  const ord = Number(it.ordered_qty || 0);
  const rec = Number(it.received_qty || 0);
  const cost = Number(it.unit_cost || 0);
  const gstPct = Number(it.gst_percent || 0);
  const pendingQty = Math.max(0, ord - rec);
  const factor = 1 + gstPct / 100;
  const baseAmt = ord * cost;
  const gstAmt = Number(it.gst_amount || 0) > 0 ? Number(it.gst_amount) : (baseAmt * gstPct) / 100;
  const lineGrand = Number(it.line_total || 0) > 0 ? Number(it.line_total) : baseAmt + gstAmt;
  const recvAmt = rec * cost * factor;
  const pendAmt = pendingQty * cost * factor;
  return { ord, rec, pendingQty, cost, gstPct, baseAmt, gstAmt, lineGrand, recvAmt, pendAmt };
}

function getPoSummary(po) {
  const items = po?.items || [];
  const itemTotals = items.map(getItemAmounts);
  const calcSub = itemTotals.reduce((s, x) => s + x.baseAmt, 0);
  const calcGst = itemTotals.reduce((s, x) => s + x.gstAmt, 0);
  const subtotalAmt = Number(po?.subtotal_amount || 0) > 0 ? Number(po.subtotal_amount) : calcSub;
  const gstAmt = Number(po?.gst_amount || 0) > 0 ? Number(po.gst_amount) : calcGst;
  const gstPct = Number(po?.gst_percent || 0);
  const totalAmt = Number(po?.total_amount || 0);
  const receivedAmt = itemTotals.reduce((s, x) => s + x.recvAmt, 0);
  const pendingAmt = Math.max(0, totalAmt - receivedAmt);
  return { subtotalAmt, gstPct, gstAmt, totalAmt, receivedAmt, pendingAmt };
}

export default function PurchaseOrders() {
  const { refreshBadges, company } = useAuth();
  const { fields: customFields, tableFields, exportFields } = useCustomFields('purchase_orders');
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [openCreate, setOpenCreate] = useState(false);
  const [quickSupOpen, setQuickSupOpen] = useState(false);
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [receivePo, setReceivePo] = useState(null);
  const [receiveLines, setReceiveLines] = useState([]);
  const [invoicePo, setInvoicePo] = useState(null);
  const [editingPoId, setEditingPoId] = useState(null);
  const [downloadOnSubmit, setDownloadOnSubmit] = useState(true);
  const [gstRates, setGstRates] = useState([]);

  const [form, setForm] = useState(createEmptyForm);

  const load = async () => {
    const [poRes, supRes, prodRes] = await Promise.all([
      api.get('/purchase-orders', { params: { status: statusFilter } }),
      api.get('/suppliers'),
      api.get('/products')
    ]);
    setOrders(poRes.data.purchaseOrders || []);
    setSuppliers(supRes.data.suppliers || []);
    setProducts(prodRes.data.products || []);
    refreshBadges();
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const handleAddItem = () => {
    const defaultItemGst = form.gst_percent === 'mixed' ? (gstRates[0]?.code ?? '18') : String(form.gst_percent ?? '18');
    setForm((f) => ({
      ...f,
      items: [...f.items, { product_id: '', ordered_qty: 1, unit_cost: 0, gst_percent: defaultItemGst }]
    }));
  };

  const handleDefaultGstChange = (val) => {
    if (val === 'mixed') return;
    const clean = String(Math.max(0, Number(val || 0)));
    setForm((f) => ({
      ...f,
      gst_percent: clean,
      items: f.items.map((it) => ({ ...it, gst_percent: clean }))
    }));
  };

  const handleItemGstChange = (idx, val) => {
    setForm((f) => {
      const nextItems = f.items.map((x, i) => (i === idx ? { ...x, gst_percent: val } : x));
      const uniqueRates = [...new Set(nextItems.map((it) => String(Number(it.gst_percent || 0))))];
      return {
        ...f,
        gst_percent: uniqueRates.length === 1 ? uniqueRates[0] : 'mixed',
        items: nextItems
      };
    });
  };

  const handleProductChange = (idx, prodId) => {
    const prod = products.find((p) => String(p.id) === String(prodId));
    setForm((f) => {
      const next = [...f.items];
      next[idx] = { ...next[idx], product_id: prodId, unit_cost: prod ? Number(prod.unit_cost) : 0 };
      return { ...f, items: next };
    });
  };

  const openCreateModal = () => {
    setEditingPoId(null);
    setForm(createEmptyForm());
    setOpenCreate(true);
  };

  const openEditModal = (po) => {
    setEditingPoId(po.id);
    const mappedItems = (po.items || []).map((it) => ({
      product_id: String(it.product_id),
      ordered_qty: Number(it.ordered_qty || 1),
      unit_cost: Number(it.unit_cost || 0),
      gst_percent: String(Number(it.gst_percent ?? po.gst_percent ?? 0))
    }));
    const uniqueRates = [...new Set(mappedItems.map((it) => it.gst_percent))];
    setForm({
      supplier_id: String(po.supplier_id || ''),
      expected_date: po.expected_date ? String(po.expected_date).slice(0, 10) : '',
      status: po.status || 'ordered',
      gst_percent: uniqueRates.length === 1 ? uniqueRates[0] : 'mixed',
      notes: po.notes || '',
      custom_fields: po.custom_fields || {},
      items: mappedItems
    });
    setOpenCreate(true);
  };

  const handleCreatePO = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        gst_percent: form.gst_percent === 'mixed' ? 0 : Number(form.gst_percent || 0)
      };
      let targetPoId = editingPoId;
      if (editingPoId) {
        await api.put(`/purchase-orders/${editingPoId}`, payload);
      } else {
        const res = await api.post('/purchase-orders', payload);
        targetPoId = res.data?.id;
      }

      setOpenCreate(false);
      setEditingPoId(null);
      setForm(createEmptyForm());

      const poRes = await api.get('/purchase-orders', { params: { status: statusFilter } });
      const latestOrders = poRes.data.purchaseOrders || [];
      setOrders(latestOrders);
      refreshBadges();

      if (downloadOnSubmit && targetPoId) {
        const targetPo = latestOrders.find((o) => String(o.id) === String(targetPoId));
        if (targetPo) {
          setInvoicePo(targetPo);
          downloadPOInvoicePDF(targetPo);
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save PO');
    }
  };

  const handleStatusChange = async (id, status) => {
    await api.patch(`/purchase-orders/${id}/status`, { status });
    load();
  };

  const openReceiveModal = (po) => {
    setReceivePo(po);
    setReceiveLines(
      (po.items || []).map((it) => ({
        po_item_id: it.id,
        product_name: it.product_name,
        unit: it.unit,
        unit_cost: Number(it.unit_cost || 0),
        gst_percent: Number(it.gst_percent ?? po.gst_percent ?? 0),
        requires_serial: !!it.requires_serial,
        ordered_qty: Number(it.ordered_qty),
        already_received: Number(it.received_qty),
        remaining: Number(it.ordered_qty) - Number(it.received_qty),
        receive_qty: Number(it.ordered_qty) - Number(it.received_qty),
        serials_text: ''
      }))
    );
  };

  const handleConfirmReceive = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        items: receiveLines.map((l) => ({
          po_item_id: l.po_item_id,
          receive_qty: Number(l.receive_qty || 0),
          serial_numbers: l.serials_text
            ? l.serials_text.split(',').map((s) => s.trim()).filter(Boolean)
            : []
        }))
      };
      await api.post(`/purchase-orders/${receivePo.id}/receive`, payload);
      setReceivePo(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to receive goods');
    }
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((po) => {
      if (supplierFilter && String(po.supplier_id) !== String(supplierFilter)) return false;
      const ordDate = po.order_date ? String(po.order_date).slice(0, 10) : '';
      if (dateFrom && (!ordDate || ordDate < dateFrom)) return false;
      if (dateTo && (!ordDate || ordDate > dateTo)) return false;
      if (!q) return true;
      const hay = [
        po.po_number,
        po.supplier_name,
        po.destination_name,
        po.notes,
        ...(po.items || []).flatMap((it) => [it.product_name, it.sku])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, searchQuery, supplierFilter, dateFrom, dateTo]);

  const bulk = useBulkSelect(filteredOrders, {
    isSelectable: (po) => ['draft', 'ordered', 'cancelled'].includes(po.status)
  });

  const buildExportRows = () => filteredOrders.map((po, idx) => {
    const summary = getPoSummary(po);
    const orderedQty = (po.items || []).reduce((s, it) => s + Number(it.ordered_qty || 0), 0);
    const receivedQty = (po.items || []).reduce((s, it) => s + Number(it.received_qty || 0), 0);
    const pendingQty = Math.max(0, orderedQty - receivedQty);
    return {
      s_no: idx + 1,
      po_number: po.po_number,
      status: String(po.status || '').replace(/_/g, ' ').toUpperCase(),
      supplier: po.supplier_name,
      destination: po.destination_name,
      order_date: formatDate(po.order_date),
      expected_eta: formatDate(po.expected_date),
      received_date: po.received_date ? formatDateTime(po.received_date) : '-',
      ordered_qty: orderedQty,
      received_qty: receivedQty,
      pending_qty: pendingQty,
      currency: po.currency || 'INR',
      subtotal: summary.subtotalAmt.toFixed(2),
      gst_percent: `${summary.gstPct}%`,
      gst_amount: summary.gstAmt.toFixed(2),
      total_amount: summary.totalAmt.toFixed(2),
      received_amount: summary.receivedAmt.toFixed(2),
      pending_amount: summary.pendingAmt.toFixed(2),
      ...getCustomFieldExportObj(exportFields, po.custom_fields)
    };
  });

  const handleExportCSV = () => {
    if (!filteredOrders.length) return;
    downloadCSV(`purchase_orders${statusFilter ? `_${statusFilter}` : ''}.csv`, buildExportRows());
  };

  const handleExportPDF = () => {
    if (!filteredOrders.length) return;
    const rows = buildExportRows();
    const fmtNum = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    downloadPDF({
      title: 'SK Geo Drill - Supplier Purchase Orders',
      subtitle: `Status: ${statusFilter ? statusFilter.replace(/_/g, ' ').toUpperCase() : 'ALL'} | Total POs: ${rows.length} | Generated: ${formatDateTime(new Date().toISOString())}`,
      columns: [
        'S.No', 'PO Number', 'Status', 'Supplier', 'Order Date', 'Received Date', 'Ord', 'Rec', 'Pend', 'Curr', 'Subtotal', 'GST', 'Total Amt', 'Recv Amt', 'Pend Amt',
        ...exportFields.map((f) => f.label)
      ],
      rows: rows.map((r, idx) => [
        r.s_no, r.po_number, r.status, r.supplier, r.order_date, r.received_date,
        r.ordered_qty, r.received_qty, r.pending_qty, r.currency,
        fmtNum(r.subtotal), `${fmtNum(r.gst_amount)} (${r.gst_percent})`, fmtNum(r.total_amount), fmtNum(r.received_amount), fmtNum(r.pending_amount),
        ...exportFields.map((f) => formatCustomFieldValue(f, filteredOrders[idx]?.custom_fields))
      ]),
      columnStyles: {
        0: { halign: 'center', cellWidth: 'wrap' },
        1: { cellWidth: 'wrap', fontStyle: 'bold' },
        2: { cellWidth: 'wrap' },
        4: { cellWidth: 'wrap' },
        5: { cellWidth: 'wrap' },
        6: { halign: 'right', cellWidth: 'wrap' },
        7: { halign: 'right', cellWidth: 'wrap' },
        8: { halign: 'right', cellWidth: 'wrap' },
        9: { halign: 'center', cellWidth: 'wrap' },
        10: { halign: 'right', cellWidth: 'wrap' },
        11: { halign: 'right', cellWidth: 'wrap' },
        12: { halign: 'right', cellWidth: 'wrap', fontStyle: 'bold' },
        13: { halign: 'right', cellWidth: 'wrap' },
        14: { halign: 'right', cellWidth: 'wrap' }
      },
      filename: `purchase_orders${statusFilter ? `_${statusFilter}` : ''}.pdf`
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-blue-600" />
            Supplier Purchase Orders (Inbound to India Main Hub)
          </h1>
          <p className="text-xs text-slate-500">
            Track lifecycle: Ordered → In-Transit to India → Partially Received / Received into India Main Hub.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!filteredOrders.length}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={!filteredOrders.length}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> New Purchase Order
          </button>
        </div>
      </div>

      {/* Search, Filters & Status Pills */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PO #, supplier, product or SKU..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="Order Date From"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Order Date To"
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            {(searchQuery || supplierFilter || dateFrom || dateTo || statusFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSupplierFilter('');
                  setDateFrom('');
                  setDateTo('');
                  setStatusFilter('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg"
                title="Reset Filters"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-2">
            {['', 'ordered', 'in_transit', 'partially_received', 'received'].map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize ${
                  statusFilter === st ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {st ? st.replace(/_/g, ' ') : 'All POs'}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Showing {filteredOrders.length} of {orders.length} POs
          </span>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        totalSelectable={bulk.selectableIds.length}
        allSelected={bulk.allSelected}
        onToggleAll={bulk.toggleAll}
        onClear={bulk.clearSelection}
        deleting={bulk.deleting}
        itemLabel="purchase order"
        showSelectAllBar
        onDelete={() =>
          bulk.runBulkDelete({
            itemLabel: 'purchase order',
            deleteOne: (id) => api.delete(`/purchase-orders/${id}`),
            onAfter: load
          })
        }
      />

      <div className="space-y-4">
        {filteredOrders.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No purchase orders match the selected search or filters.
          </div>
        ) : filteredOrders.map((po) => {
          const summary = getPoSummary(po);
          const canDeletePo = ['draft', 'ordered', 'cancelled'].includes(po.status);
          return (
          <div key={po.id} className={`bg-white rounded-xl border p-5 shadow-xs ${bulk.isSelected(po.id) ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2.5">
                  {canDeletePo && (
                    <input
                      type="checkbox"
                      checked={bulk.isSelected(po.id)}
                      onChange={() => bulk.toggleOne(po.id)}
                      aria-label={`Select ${po.po_number}`}
                      className="rounded border-slate-300 text-blue-600"
                    />
                  )}
                  <span className="text-sm font-bold text-blue-700">{po.po_number}</span>
                  <StatusBadge status={po.status} />
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Supplier: <b className="text-slate-800">{po.supplier_name}</b> • Dest: <b>{po.destination_name}</b> • Ordered: {formatDate(po.order_date)} • ETA: {formatDate(po.expected_date)}
                  {po.received_date && (
                    <span className="ml-1 text-emerald-700 font-semibold">
                      • Received: {formatDateTime(po.received_date)}
                    </span>
                  )}
                </div>
                <CustomFieldBadges fields={tableFields} values={po.custom_fields} />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="text-right px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 uppercase">Subtotal</div>
                  <div className="text-xs font-semibold text-slate-700">{formatCurrency(summary.subtotalAmt, po.currency)}</div>
                </div>
                <div className="text-right px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200">
                  <div className="text-[10px] text-indigo-700 font-semibold uppercase">GST ({summary.gstPct}%)</div>
                  <div className="text-xs font-semibold text-indigo-800">{formatCurrency(summary.gstAmt, po.currency)}</div>
                </div>
                <div className="text-right px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200">
                  <div className="text-[10px] text-blue-700 font-semibold uppercase">Total Amount</div>
                  <div className="text-sm font-bold text-slate-900">{formatCurrency(summary.totalAmt, po.currency)}</div>
                </div>
                <div className="text-right px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] text-emerald-700 font-semibold uppercase">Received Amt</div>
                  <div className="text-xs font-bold text-emerald-800">{formatCurrency(summary.receivedAmt, po.currency)}</div>
                </div>
                <div className="text-right px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200">
                  <div className="text-[10px] text-amber-700 font-semibold uppercase">Pending Amt</div>
                  <div className="text-xs font-bold text-amber-800">{formatCurrency(summary.pendingAmt, po.currency)}</div>
                </div>

                {['draft', 'ordered', 'in_transit'].includes(po.status) && (
                  <button
                    type="button"
                    onClick={() => openEditModal(po)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
                    title="Edit Qty / Items / GST"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setInvoicePo(po)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  title="Preview PO Invoice"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-600" /> Invoice
                </button>
                <button
                  type="button"
                  onClick={() => downloadPOInvoicePDF(po)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                  title="Download PO Invoice PDF"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>

                {po.status === 'ordered' && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(po.id, 'in_transit')}
                    className="px-3 py-1.5 rounded-lg border border-indigo-300 text-indigo-700 bg-indigo-50 text-xs font-semibold hover:bg-indigo-100"
                  >
                    Mark In-Transit
                  </button>
                )}

                {['ordered', 'in_transit', 'partially_received'].includes(po.status) && (
                  <button
                    type="button"
                    onClick={() => openReceiveModal(po)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Receive at India Hub
                  </button>
                )}

                {['draft', 'ordered', 'cancelled'].includes(po.status) && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Delete ${po.po_number}?`)) return;
                      try {
                        await api.delete(`/purchase-orders/${po.id}`);
                        load();
                      } catch (err) {
                        alert(err.response?.data?.message || 'Failed to delete PO');
                      }
                    }}
                    title="Delete PO"
                    className="p-1.5 rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-slate-500 uppercase bg-slate-50">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-center">Ordered</th>
                    <th className="px-3 py-2 text-center">Received</th>
                    <th className="px-3 py-2 text-center">Pending</th>
                    <th className="px-3 py-2 text-right">Unit Cost</th>
                    <th className="px-3 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">Received Amt</th>
                    <th className="px-3 py-2 text-right">Pending Amt</th>
                    <th className="px-3 py-2 text-right">Total Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(po.items || []).map((it) => {
                    const row = getItemAmounts(it);
                    return (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium">{it.product_name} <span className="text-slate-400">({it.sku})</span></td>
                        <td className="px-3 py-2 text-center">{row.ord} {it.unit}</td>
                        <td className="px-3 py-2 text-center font-semibold text-emerald-700">{row.rec} {it.unit}</td>
                        <td className={`px-3 py-2 text-center font-semibold ${row.pendingQty > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                          {row.pendingQty} {it.unit}
                        </td>
                        <td className="px-3 py-2 text-right">{formatCurrency(row.cost, po.currency)}</td>
                        <td className="px-3 py-2 text-right text-indigo-700">
                          {row.gstPct}% ({formatCurrency(row.gstAmt, po.currency)})
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700">{formatCurrency(row.recvAmt, po.currency)}</td>
                        <td className={`px-3 py-2 text-right font-semibold ${row.pendAmt > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                          {formatCurrency(row.pendAmt, po.currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-slate-900">{formatCurrency(row.lineGrand, po.currency)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          );
        })}
      </div>

      {/* Create / Edit PO Modal */}
      <Modal
        open={openCreate}
        onClose={() => { setOpenCreate(false); setEditingPoId(null); }}
        title={editingPoId ? 'Edit Purchase Order (Update Qty / GST)' : 'Create Supplier Purchase Order'}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleCreatePO} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Supplier *</label>
                <button type="button" onClick={() => setQuickSupOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">+ New Supplier</button>
              </div>
              <select
                required
                value={form.supplier_id}
                onChange={(e) => {
                  const supId = e.target.value;
                  const sup = suppliers.find((s) => String(s.id) === String(supId));
                  let autoExpected = form.expected_date;
                  if (sup && Number(sup.lead_time_days) > 0) {
                    const dt = new Date();
                    dt.setDate(dt.getDate() + Number(sup.lead_time_days));
                    autoExpected = dt.toISOString().slice(0, 10);
                  }
                  setForm((f) => ({ ...f, supplier_id: supId, expected_date: autoExpected }));
                }}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              >
                <option value="">Select Supplier</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Date</label>
              <input
                type="date"
                value={form.expected_date}
                onChange={(e) => setForm((f) => ({ ...f, expected_date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <GstRateSelect
                value={String(form.gst_percent ?? '18')}
                onChange={handleDefaultGstChange}
                onListLoaded={setGstRates}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">Order Items * (Amounts &amp; GST recalculate automatically on qty change)</label>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setQuickProdOpen(true)} className="text-xs font-semibold text-emerald-600 hover:underline">+ New Product</button>
                <button type="button" onClick={handleAddItem} className="text-xs font-semibold text-blue-600 hover:underline">+ Add Line</button>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold text-slate-500 uppercase">
              <div className="col-span-4">Product</div>
              <div className="col-span-1">Qty</div>
              <div className="col-span-2">Unit Cost</div>
              <div className="col-span-1">GST %</div>
              <div className="col-span-2 text-right">GST Amt</div>
              <div className="col-span-2 text-right">Line Total</div>
            </div>

            {form.items.map((item, idx) => {
              const rowAmt = getItemAmounts(item);
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    required
                    value={item.product_id}
                    onChange={(e) => handleProductChange(idx, e.target.value)}
                    className="col-span-4 px-2.5 py-2 text-xs border rounded-lg"
                  >
                    <option value="">Select Product</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                  </select>
                  <input
                    type="number"
                    min="1"
                    required
                    value={item.ordered_qty}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((f) => ({
                        ...f,
                        items: f.items.map((x, i) => (i === idx ? { ...x, ordered_qty: val } : x))
                      }));
                    }}
                    className="col-span-1 px-2 py-2 text-xs border rounded-lg"
                    placeholder="Qty"
                  />
                  <input
                    type="number"
                    required
                    value={item.unit_cost}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((f) => ({
                        ...f,
                        items: f.items.map((x, i) => (i === idx ? { ...x, unit_cost: val } : x))
                      }));
                    }}
                    className="col-span-2 px-2.5 py-2 text-xs border rounded-lg"
                    placeholder="Unit Cost"
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    list="dynamic-gst-options"
                    value={item.gst_percent ?? ''}
                    onChange={(e) => handleItemGstChange(idx, e.target.value)}
                    className="col-span-1 px-2 py-2 text-xs border rounded-lg"
                    placeholder="%"
                  />
                  <div className="col-span-2 px-2 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg text-right">
                    {formatCurrency(rowAmt.gstAmt, 'INR')}
                  </div>
                  <div className="col-span-2 flex items-center gap-1">
                    <div className="flex-1 px-2 py-2 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg text-right">
                      {formatCurrency(rowAmt.lineGrand, 'INR')}
                    </div>
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded"
                        title="Remove line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {(() => {
              const subtotal = form.items.reduce((s, it) => s + getItemAmounts(it).baseAmt, 0);
              const totalGst = form.items.reduce((s, it) => s + getItemAmounts(it).gstAmt, 0);
              const grandTotal = subtotal + totalGst;
              return (
                <div className="flex flex-wrap justify-end gap-3 pt-2">
                  <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    Subtotal (Taxable): <b className="text-slate-900">{formatCurrency(subtotal, 'INR')}</b>
                  </div>
                  <div className="px-3.5 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-800">
                    GST Amount: <b className="text-indigo-900">{formatCurrency(totalGst, 'INR')}</b>
                  </div>
                  <div className="px-4 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                    Total Amount (incl. GST): <span className="text-sm font-bold text-blue-800">{formatCurrency(grandTotal, 'INR')}</span>
                  </div>
                </div>
              );
            })()}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border rounded-lg"
              placeholder="Delivery terms or reference..."
            />
          </div>

          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadOnSubmit}
                onChange={(e) => setDownloadOnSubmit(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Generate &amp; Download PO Invoice PDF immediately on submit
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setOpenCreate(false); setEditingPoId(null); }} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                {editingPoId
                  ? (downloadOnSubmit ? 'Update PO & Download Invoice' : 'Update PO')
                  : (downloadOnSubmit ? 'Create PO & Download Invoice' : 'Submit PO')}
              </button>
            </div>
          </div>
          <datalist id="dynamic-gst-options">
            {gstRates.map((r) => (
              <option key={r.id || r.code} value={r.code}>{r.name}</option>
            ))}
          </datalist>
        </form>
      </Modal>

      {/* Receive Goods Modal */}
      <Modal open={!!receivePo} onClose={() => setReceivePo(null)} title={`Receive Goods — ${receivePo?.po_number}`} maxWidth="max-w-2xl">
        <form onSubmit={handleConfirmReceive} className="space-y-4">
          <p className="text-xs text-slate-500">
            Enter received quantities at India Main Hub. Decreasing quantity automatically recalculates that product&apos;s Cost + GST and Total Amount.
          </p>
          {receiveLines.map((line, idx) => {
            const qtyNow = Math.max(0, Number(line.receive_qty || 0));
            const afterPending = Math.max(0, Number(line.remaining) - qtyNow);
            const gstPct = Number(line.gst_percent || 0);
            const unitCost = Number(line.unit_cost || 0);
            const recvBase = qtyNow * unitCost;
            const recvGst = (recvBase * gstPct) / 100;
            const receivingNowAmt = recvBase + recvGst;
            const afterPendingAmt = afterPending * unitCost * (1 + gstPct / 100);
            const curr = receivePo?.currency || 'INR';
            return (
              <div key={line.po_item_id} className="p-3.5 rounded-lg border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900">{line.product_name}</span>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      Ordered: {line.ordered_qty} {line.unit}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Received: {line.already_received} {line.unit}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                      Pending: {line.remaining} {line.unit}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Receive Now Qty</label>
                    <input
                      type="number"
                      min="0"
                      max={line.remaining}
                      value={line.receive_qty}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReceiveLines((prev) => prev.map((x, i) => (i === idx ? { ...x, receive_qty: val } : x)));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border rounded"
                    />
                  </div>
                  <div className="text-[11px] text-slate-600 pb-0.5 space-y-0.5">
                    <div>
                      Unit Cost: <b>{formatCurrency(unitCost, curr)}</b> + <span className="text-indigo-700 font-semibold">GST {gstPct}%</span>
                    </div>
                    <div>
                      GST Amt: <b className="text-indigo-700">{formatCurrency(recvGst, curr)}</b>
                    </div>
                    <div>
                      Line Total (incl. GST): <b className="text-emerald-700">{formatCurrency(receivingNowAmt, curr)}</b>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 pb-0.5 space-y-0.5">
                    <div>
                      Balance Pending:{' '}
                      <b className={afterPending > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                        {afterPending} {line.unit}
                      </b>
                    </div>
                    <div>
                      Pending Amt (incl. GST):{' '}
                      <b className={afterPendingAmt > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                        {formatCurrency(afterPendingAmt, curr)}
                      </b>
                    </div>
                  </div>
                </div>
                {line.requires_serial && qtyNow > 0 && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Chassis / Rig Numbers <span className="font-normal text-slate-400">(comma separated for {qtyNow} unit{qtyNow > 1 ? 's' : ''}, optional)</span>
                    </label>
                    <input
                      type="text"
                      value={line.serials_text || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReceiveLines((prev) => prev.map((x, i) => (i === idx ? { ...x, serials_text: val } : x)));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border rounded font-mono"
                      placeholder="e.g. C200-01, C200-02 (leave blank to auto-generate)"
                    />
                  </div>
                )}
              </div>
            );
          })}

          {(() => {
            const curr = receivePo?.currency || 'INR';
            const totalSub = receiveLines.reduce((s, l) => s + Math.max(0, Number(l.receive_qty || 0)) * Number(l.unit_cost || 0), 0);
            const totalGst = receiveLines.reduce(
              (s, l) => s + (Math.max(0, Number(l.receive_qty || 0)) * Number(l.unit_cost || 0) * Number(l.gst_percent || 0)) / 100,
              0
            );
            const totalGrand = totalSub + totalGst;
            const totalPend = receiveLines.reduce((s, l) => {
              const rem = Math.max(0, Number(l.remaining) - Math.max(0, Number(l.receive_qty || 0)));
              return s + rem * Number(l.unit_cost || 0) * (1 + Number(l.gst_percent || 0) / 100);
            }, 0);
            return (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap gap-3">
                  <span>Subtotal: <b className="text-slate-900">{formatCurrency(totalSub, curr)}</b></span>
                  <span className="text-indigo-700">GST: <b>{formatCurrency(totalGst, curr)}</b></span>
                  <span className="text-amber-700">Pending (incl. GST): <b>{formatCurrency(totalPend, curr)}</b></span>
                </div>
                <div className="text-sm font-bold text-emerald-700">
                  Total Amount (incl. GST): {formatCurrency(totalGrand, curr)}
                </div>
              </div>
            );
          })()}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReceivePo(null)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg">Confirm Receipt & Update Stock</button>
          </div>
        </form>
      </Modal>

      <QuickSupplierModal
        open={quickSupOpen}
        onClose={() => setQuickSupOpen(false)}
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, supplier_id: String(id) }));
        }}
      />
      <QuickProductModal
        open={quickProdOpen}
        onClose={() => setQuickProdOpen(false)}
        onCreated={async () => { await load(); }}
      />

      {/* PO Invoice Preview & Download Modal */}
      <Modal
        open={!!invoicePo}
        onClose={() => setInvoicePo(null)}
        title={`Purchase Order Invoice — ${invoicePo?.po_number || ''}`}
        maxWidth="max-w-3xl"
      >
        {invoicePo && (() => {
          const items = invoicePo.items || [];
          const summary = getPoSummary(invoicePo);
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 p-4 rounded-xl bg-slate-900 text-white">
                <div className="flex items-center gap-3">
                  {company?.logo_data && (
                    <img
                      src={company.logo_data}
                      alt={company.company_name || 'Company Logo'}
                      className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 shrink-0"
                    />
                  )}
                  <div>
                    <div className="text-lg font-bold tracking-tight uppercase">{company?.company_name || 'SK GEO DRILL'}</div>
                    <div className="text-xs text-slate-300 mt-0.5">Purchase Order / Supplier Invoice</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-blue-300">{invoicePo.po_number}</div>
                  <div className="mt-1"><StatusBadge status={invoicePo.status} /></div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-blue-700 uppercase text-[11px]">Supplier / Vendor</div>
                  <div className="text-sm font-bold text-slate-900">{invoicePo.supplier_name}</div>
                  {invoicePo.supplier_code && <div className="text-slate-600">Code: {invoicePo.supplier_code}</div>}
                  {invoicePo.supplier_contact && <div className="text-slate-600">Attn: {invoicePo.supplier_contact}</div>}
                  {(invoicePo.supplier_phone || invoicePo.supplier_email) && (
                    <div className="text-slate-600">
                      {[invoicePo.supplier_phone, invoicePo.supplier_email].filter(Boolean).join(' • ')}
                    </div>
                  )}
                  {(invoicePo.supplier_address || invoicePo.supplier_city || invoicePo.supplier_country) && (
                    <div className="text-slate-600">
                      {[invoicePo.supplier_address, invoicePo.supplier_city, invoicePo.supplier_country].filter(Boolean).join(', ')}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-blue-700 uppercase text-[11px]">Deliver To / Order Info</div>
                  <div className="text-sm font-bold text-slate-900">{company?.company_name || 'SK Geo Drill'} — {invoicePo.destination_name}</div>
                  {(invoicePo.destination_address || invoicePo.destination_city || invoicePo.destination_country) && (
                    <div className="text-slate-600">
                      {[invoicePo.destination_address, invoicePo.destination_city, invoicePo.destination_country].filter(Boolean).join(', ')}
                    </div>
                  )}
                  <div className="text-slate-600">Order Date: <b>{formatDate(invoicePo.order_date)}</b></div>
                  <div className="text-slate-600">Expected ETA: <b>{formatDate(invoicePo.expected_date)}</b></div>
                  {invoicePo.received_date && (
                    <div className="text-emerald-700 font-semibold">
                      Received: {formatDateTime(invoicePo.received_date)}
                    </div>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 text-left">#</th>
                      <th className="py-2 px-3 text-left">SKU</th>
                      <th className="py-2 px-3 text-left">Product</th>
                      <th className="py-2 px-3 text-right">Ordered</th>
                      <th className="py-2 px-3 text-right">Received</th>
                      <th className="py-2 px-3 text-right">Unit Cost</th>
                      <th className="py-2 px-3 text-right">GST %</th>
                      <th className="py-2 px-3 text-right">GST Amt</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((it, idx) => {
                      const row = getItemAmounts(it);
                      return (
                        <tr key={it.id || idx}>
                          <td className="py-2 px-3 text-slate-500">{idx + 1}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{it.sku}</td>
                          <td className="py-2 px-3 font-medium text-slate-900">{it.product_name}</td>
                          <td className="py-2 px-3 text-right">{row.ord} {it.unit}</td>
                          <td className="py-2 px-3 text-right text-emerald-700 font-semibold">{row.rec}</td>
                          <td className="py-2 px-3 text-right">{formatCurrency(row.cost, invoicePo.currency)}</td>
                          <td className="py-2 px-3 text-right text-indigo-700">{row.gstPct}%</td>
                          <td className="py-2 px-3 text-right text-indigo-700">{formatCurrency(row.gstAmt, invoicePo.currency)}</td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900">
                            {formatCurrency(row.lineGrand, invoicePo.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="text-xs text-slate-600 max-w-sm">
                  {invoicePo.notes && (
                    <>
                      <span className="font-semibold text-slate-800">Notes: </span>
                      {invoicePo.notes}
                    </>
                  )}
                </div>
                <div className="w-full sm:w-72 p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Taxable Subtotal:</span>
                    <span className="font-semibold text-slate-900">{formatCurrency(summary.subtotalAmt, invoicePo.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-indigo-700">GST ({summary.gstPct}%):</span>
                    <span className="font-semibold text-indigo-700">{formatCurrency(summary.gstAmt, invoicePo.currency)}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="font-semibold text-slate-800">PO Total Amount:</span>
                    <span className="font-bold text-slate-900">{formatCurrency(summary.totalAmt, invoicePo.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-700">Received Amount:</span>
                    <span className="font-bold text-emerald-700">{formatCurrency(summary.receivedAmt, invoicePo.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-700">Pending Amount:</span>
                    <span className="font-bold text-amber-700">{formatCurrency(summary.pendingAmt, invoicePo.currency)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setInvoicePo(null)}
                  className="px-4 py-2 text-xs font-semibold border rounded-lg"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => downloadPOInvoicePDF(invoicePo)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-rose-300 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF Invoice
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
