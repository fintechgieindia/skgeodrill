import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Plus, Edit2, Trash2, Search, X } from 'lucide-react';
import api from '../api/client';
import Modal from '../components/Modal';
import { CountrySelect, applyCountryPhoneCode, normalizeOptionalPhone } from '../components/QuickAddModals';
import { useCustomFields, CustomFieldInputs, formatCustomFieldValue } from '../components/CustomFields';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';

const EMPTY = { code: '', name: '', contact_person: '', email: '', phone: '+91 ', country: 'India', city: '', currency: 'INR', lead_time_days: 14, custom_fields: {} };

export default function Suppliers() {
  const { fields: customFields, tableFields } = useCustomFields('suppliers');
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);

  const load = async () => {
    const res = await api.get('/suppliers');
    setSuppliers(res.data.suppliers || []);
  };

  useEffect(() => { load(); }, []);

  const countries = useMemo(
    () => [...new Set(suppliers.map((s) => s.country).filter(Boolean))].sort(),
    [suppliers]
  );

  const currencies = useMemo(
    () => [...new Set(suppliers.map((s) => s.currency).filter(Boolean))].sort(),
    [suppliers]
  );

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (countryFilter && s.country !== countryFilter) return false;
      if (currencyFilter && s.currency !== currencyFilter) return false;
      if (!q) return true;
      return [s.code, s.name, s.contact_person, s.phone, s.email, s.city, s.country]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [suppliers, search, countryFilter, currencyFilter]);

  const bulk = useBulkSelect(filteredSuppliers);

  const openNew = () => {
    setEditing(null);
    setForm({ ...EMPTY, custom_fields: {} });
    setOpen(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({
      code: s.code,
      name: s.name,
      contact_person: s.contact_person || '',
      email: s.email || '',
      phone: s.phone || '',
      country: s.country || 'India',
      city: s.city || '',
      currency: s.currency || 'INR',
      lead_time_days: s.lead_time_days || 14,
      custom_fields: s.custom_fields || {}
    });
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form, phone: normalizeOptionalPhone(form.phone) };
      if (editing) {
        await api.put(`/suppliers/${editing.id}`, payload);
      } else {
        await api.post('/suppliers', payload);
      }
      setOpen(false);
      setEditing(null);
      setForm(EMPTY);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save supplier');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-600" /> Suppliers Master
          </h1>
          <p className="text-xs text-slate-500">Manage vehicle & spare parts suppliers supplying India Main Hub.</p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" /> Add Supplier
        </button>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, supplier name, contact, phone or email..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Currencies</option>
            {currencies.map((cur) => (
              <option key={cur} value={cur}>{cur}</option>
            ))}
          </select>
          {(search || countryFilter || currencyFilter) && (
            <button
              type="button"
              onClick={() => { setSearch(''); setCountryFilter(''); setCurrencyFilter(''); }}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg"
              title="Reset Filters"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        totalSelectable={bulk.selectableIds.length}
        allSelected={bulk.allSelected}
        onToggleAll={bulk.toggleAll}
        onClear={bulk.clearSelection}
        deleting={bulk.deleting}
        itemLabel="supplier"
        onDelete={() =>
          bulk.runBulkDelete({
            itemLabel: 'supplier',
            deleteOne: (id) => api.delete(`/suppliers/${id}`),
            onAfter: load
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
                    aria-label="Select all suppliers"
                    className="rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="px-4 py-3 text-center w-14">S.No</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Supplier Name</th>
                <th className="px-4 py-3">Contact Person</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Currency</th>
                <th className="px-4 py-3 text-center">Lead Time</th>
                <th className="px-4 py-3 text-center">Total POs</th>
                {tableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={12 + tableFields.length} className="px-4 py-8 text-center text-slate-500">
                    No suppliers match the selected filters.
                  </td>
                </tr>
              ) : filteredSuppliers.map((s, idx) => (
                <tr key={s.id} className={bulk.isSelected(s.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                  <td className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={bulk.isSelected(s.id)}
                      onChange={() => bulk.toggleOne(s.id)}
                      aria-label={`Select ${s.name}`}
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-700">{s.code}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{s.name}</td>
                  <td className="px-4 py-3">{s.contact_person || '—'}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{s.phone || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{s.email || '—'}</td>
                  <td className="px-4 py-3">{[s.city, s.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-4 py-3 font-medium">{s.currency}</td>
                  <td className="px-4 py-3 text-center">{s.lead_time_days} days</td>
                  <td className="px-4 py-3 text-center font-bold">{s.total_orders}</td>
                  {tableFields.map((f) => (
                    <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, s.custom_fields)}</td>
                  ))}
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => openEdit(s)} title="Edit" className="p-1.5 rounded hover:bg-slate-100 text-slate-600">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Delete supplier ${s.name}?`)) return;
                          try {
                            await api.delete(`/suppliers/${s.id}`);
                            load();
                          } catch (err) {
                            alert(err.response?.data?.message || 'Failed to delete supplier');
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
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit Supplier — ${editing.code}` : 'Add Supplier'}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Code *</label>
              <input required disabled={!!editing} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg disabled:bg-slate-100" placeholder="SUP-04" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Person</label>
              <input value={form.contact_person} onChange={(e) => setForm((f) => ({ ...f, contact_person: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <CountrySelect
              value={form.country}
              onChange={(country, autoCurrency, autoPhoneCode) =>
                setForm((f) => ({
                  ...f,
                  country,
                  currency: autoCurrency || f.currency,
                  phone: applyCountryPhoneCode(f.phone, autoPhoneCode)
                }))
              }
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Currency <span className="font-normal text-slate-400">(Auto)</span></label>
              <input value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} className="w-full px-3 py-2 text-sm border rounded-lg uppercase" placeholder="INR / GHS / USD" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lead Time (Days)</label>
              <input type="number" value={form.lead_time_days} onChange={(e) => setForm((f) => ({ ...f, lead_time_days: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
          </div>
          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">{editing ? 'Update Supplier' : 'Save Supplier'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
