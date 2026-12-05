import React, { useEffect, useState } from 'react';
import { Edit2, Plus, Receipt, Trash2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import { QuickExpenseCategoryModal } from '../components/QuickAddModals';
import { formatDate } from '../utils/format';
import { useCustomFields, CustomFieldInputs, formatCustomFieldValue } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

const formatAmount = (amount) => Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const createEmptyExpense = () => ({
  category_id: '',
  location_id: '',
  po_id: '',
  transfer_id: '',
  expense_date: new Date().toISOString().slice(0, 10),
  amount: '',
  currency: 'INR',
  exchange_rate_to_inr: 1,
  vendor_or_payee: '',
  invoice_ref: '',
  notes: '',
  custom_fields: {}
});

export default function ExpensesPage({ scope }) {
  const isPurchase = scope === 'purchase';
  const { isWarehouseManager, isOwner, isIndiaManager, user, hasModule } = useAuth();
  const canManageEntries = isOwner || isIndiaManager || hasModule(isPurchase ? 'mod:expenses_purchase' : 'mod:expenses_export');
  const { fields: customFields, tableFields } = useCustomFields('expenses');
  const [expenses, setExpenses] = useState([]);
  const bulk = useBulkSelect(expenses, { isSelectable: () => canManageEntries });
  const [categories, setCategories] = useState([]);
  const [locations, setLocations] = useState([]);
  const [pos, setPos] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState(createEmptyExpense);

  const load = async () => {
    const reqs = [
      api.get('/expenses', { params: { scope: isPurchase ? 'purchase' : 'export_transfer' } }),
      api.get('/expenses/categories'),
      api.get('/settings/locations', { params: { active_only: 'true' } }),
      api.get('/transfers')
    ];
    if (!isWarehouseManager) reqs.push(api.get('/purchase-orders'));

    const [eRes, cRes, lRes, tRes, poRes] = await Promise.all(reqs);
    setExpenses(eRes.data.expenses || []);
    setCategories(cRes.data.categories || []);
    setLocations(lRes.data.locations || []);
    setTransfers(tRes.data.transfers || []);
    if (poRes) setPos(poRes.data.purchaseOrders || []);
  };

  useEffect(() => {
    load();
  }, [scope]);

  const totalInr = expenses.reduce((sum, e) => sum + Number(e.amount_inr || 0), 0);

  const openNewModal = () => {
    setEditingId(null);
    setForm(createEmptyExpense());
    setOpenAdd(true);
  };

  const openEditModal = (ex) => {
    setEditingId(ex.id);
    setForm({
      category_id: String(ex.category_id || ''),
      location_id: String(ex.location_id || ''),
      po_id: ex.po_id ? String(ex.po_id) : '',
      transfer_id: ex.transfer_id ? String(ex.transfer_id) : '',
      expense_date: ex.expense_date ? String(ex.expense_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
      amount: Number(ex.amount_inr ?? ex.amount ?? 0),
      currency: 'INR',
      exchange_rate_to_inr: 1,
      vendor_or_payee: ex.vendor_or_payee || '',
      invoice_ref: ex.invoice_ref || '',
      notes: ex.notes || '',
      custom_fields: ex.custom_fields || {}
    });
    setOpenAdd(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        currency: 'INR',
        exchange_rate_to_inr: 1,
        entry_scope: isPurchase ? 'purchase' : 'export_transfer',
        location_id: isWarehouseManager ? user.location_id : form.location_id
      };
      let msg = 'Expense updated!';
      if (editingId) {
        await api.put(`/expenses/${editingId}`, payload);
      } else {
        const res = await api.post('/expenses', payload);
        msg = `Expense ${res.data?.expense_number || ''} saved!`;
      }
      setOpenAdd(false);
      setEditingId(null);
      setForm(createEmptyExpense());
      setNotice(msg);
      setTimeout(() => setNotice(''), 4000);
      await load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save expense');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this expense entry?')) return;
    await api.delete(`/expenses/${id}`);
    load();
  };

  const filteredCats = categories.filter((c) =>
    isPurchase
      ? !['export', 'transfer'].includes(c.expense_scope)
      : c.expense_scope !== 'purchase'
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-emerald-600" />
            {isPurchase ? 'Purchase Expenses (Supplier & Inbound)' : (isWarehouseManager ? 'My Warehouse Expenses' : 'Export & Transfer Logistics Expenses')}
          </h1>
          <p className="text-xs text-slate-500">
            Track freight, customs, port handling, driver &amp; transport expenses linked to POs and Shipments.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
            Total: <b className="text-emerald-800 text-sm">{formatAmount(totalInr)}</b>
          </div>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> Log Expense
          </button>
        </div>
      </div>

      {canManageEntries && (
        <BulkActionBar
          selectedCount={bulk.selectedCount}
          totalSelectable={bulk.selectableIds.length}
          allSelected={bulk.allSelected}
          onToggleAll={bulk.toggleAll}
          onClear={bulk.clearSelection}
          deleting={bulk.deleting}
          itemLabel="expense"
          onDelete={() =>
            bulk.runBulkDelete({
              itemLabel: 'expense',
              deleteOne: (id) => api.delete(`/expenses/${id}`),
              onAfter: load
            })
          }
        />
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {notice && (
          <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-700">
            {notice}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                {canManageEntries && (
                  <th className="px-3 py-3 text-center w-10">
                    <input
                      type="checkbox"
                      checked={bulk.allSelected}
                      onChange={bulk.toggleAll}
                      aria-label="Select all expenses"
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </th>
                )}
                <th className="px-4 py-3">S.No</th>
                <th className="px-4 py-3">Expense ID</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Linked PO / Shipment</th>
                <th className="px-4 py-3">Vendor / Invoice</th>
                <th className="px-4 py-3 text-right">Amount</th>
                {tableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                {canManageEntries && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((ex, idx) => (
                <tr key={ex.id} className={bulk.isSelected(ex.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                  {canManageEntries && (
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={bulk.isSelected(ex.id)}
                        onChange={() => bulk.toggleOne(ex.id)}
                        aria-label={`Select ${ex.expense_number}`}
                        className="rounded border-slate-300 text-blue-600"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 font-medium text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-700">{ex.expense_number}</td>
                  <td className="px-4 py-3">{formatDate(ex.expense_date)}</td>
                  <td className="px-4 py-3 font-medium">{ex.category_name}</td>
                  <td className="px-4 py-3">{ex.location_name}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{ex.po_number || ex.transfer_number || '—'}</td>
                  <td className="px-4 py-3">
                    <div>{ex.vendor_or_payee || '—'}</div>
                    <div className="text-[11px] text-slate-400">{ex.invoice_ref}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900">{formatAmount(ex.amount_inr)}</td>
                  {tableFields.map((f) => (
                    <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, ex.custom_fields)}</td>
                  ))}
                  {canManageEntries && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(ex)}
                          className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                          title="Edit Expense"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ex.id)}
                          className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                          title="Delete Expense"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={openAdd} onClose={() => { setOpenAdd(false); setEditingId(null); }} title={editingId ? 'Edit Expense' : 'Record New Expense'}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Category *</label>
                {isOwner && (
                  <button type="button" onClick={() => setQuickCatOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">+ New Category</button>
                )}
              </div>
              <select
                required
                value={form.category_id}
                onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              >
                <option value="">Select Category</option>
                {filteredCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            {!isWarehouseManager && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Location *</label>
                <select
                  required
                  value={form.location_id}
                  onChange={(e) => setForm((f) => ({ ...f, location_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg"
                >
                  <option value="">Select Location</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
            )}
            {isPurchase ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Link Purchase Order</label>
                <select
                  value={form.po_id}
                  onChange={(e) => setForm((f) => ({ ...f, po_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg"
                >
                  <option value="">Optional PO</option>
                  {pos.map((p) => <option key={p.id} value={p.id}>{p.po_number} — {p.supplier_name}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Link Export / Transfer</label>
                <select
                  value={form.transfer_id}
                  onChange={(e) => setForm((f) => ({ ...f, transfer_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg"
                >
                  <option value="">Optional Shipment</option>
                  {transfers.map((t) => <option key={t.id} value={t.id}>{t.transfer_number} ({t.to_location_name})</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expense Date</label>
              <input
                type="date"
                value={form.expense_date}
                onChange={(e) => setForm((f) => ({ ...f, expense_date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount *</label>
              <input
                type="number"
                step="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value, currency: 'INR', exchange_rate_to_inr: 1 }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
                placeholder="Enter amount"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor / Payee</label>
              <input
                type="text"
                value={form.vendor_or_payee}
                onChange={(e) => setForm((f) => ({ ...f, vendor_or_payee: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice / Receipt Ref</label>
              <input
                type="text"
                value={form.invoice_ref}
                onChange={(e) => setForm((f) => ({ ...f, invoice_ref: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>
          </div>
          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setOpenAdd(false); setEditingId(null); }} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">{editingId ? 'Update Expense' : 'Save Expense'}</button>
          </div>
        </form>
      </Modal>

      <QuickExpenseCategoryModal
        open={quickCatOpen}
        onClose={() => setQuickCatOpen(false)}
        defaultScope={isPurchase ? 'purchase' : 'export'}
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, category_id: String(id) }));
        }}
      />
    </div>
  );
}
