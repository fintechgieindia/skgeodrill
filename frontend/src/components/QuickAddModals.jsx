import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Edit2, Plus, Trash2 } from 'lucide-react';
import api from '../api/client';
import Modal from './Modal';

function DynamicLookupSelect({
  value,
  onChange,
  endpoint,
  dataKey,
  label,
  addLabel,
  placeholder,
  defaults,
  canAdd = true,
  allowCustomFallback = false,
  customLabel,
  onListLoaded
}) {
  const [items, setItems] = useState(defaults);
  const [mode, setMode] = useState('select'); // 'select' | 'add' | 'edit'
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState(null);
  const [inputName, setInputName] = useState('');
  const wrapperRef = useRef(null);

  const loadItems = async () => {
    try {
      const res = await api.get(endpoint);
      const list = res.data[dataKey] || [];
      if (list.length) {
        setItems(list);
        if (onListLoaded) onListLoaded(list);
        if (!allowCustomFallback && !list.some((t) => String(t.code) === String(value))) {
          onChange(list[0].code);
        }
      }
      return list;
    } catch {
      return [];
    }
  };

  useEffect(() => {
    loadItems();
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [dropdownOpen]);

  const selected = items.find((t) => String(t.code) === String(value));
  const displayLabel = selected
    ? selected.name
    : (allowCustomFallback && value !== '' ? (customLabel ? customLabel(value) : String(value)) : `Select ${label}`);

  const handleAdd = async () => {
    if (!inputName.trim()) return;
    try {
      const res = await api.post(endpoint, { name: inputName.trim() });
      await loadItems();
      onChange(res.data.code);
      setInputName('');
      setMode('select');
    } catch (err) {
      alert(err.response?.data?.message || `Failed to add ${label}`);
    }
  };

  const handleEdit = async () => {
    const target = editingTarget || selected;
    if (!target?.id || !inputName.trim()) return;
    try {
      await api.put(`${endpoint}/${target.id}`, { name: inputName.trim() });
      await loadItems();
      setInputName('');
      setEditingTarget(null);
      setMode('select');
    } catch (err) {
      alert(err.response?.data?.message || `Failed to update ${label}`);
    }
  };

  const handleDelete = async (targetItem = selected) => {
    if (!targetItem?.id) return;
    if (!confirm(`Delete ${label} "${targetItem.name}"?`)) return;
    try {
      await api.delete(`${endpoint}/${targetItem.id}`);
      const remaining = await loadItems();
      if (String(targetItem.code) === String(value)) {
        onChange(remaining[0]?.code || '');
      }
    } catch (err) {
      alert(err.response?.data?.message || `Failed to delete ${label}`);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex items-center justify-between mb-1">
        <label className="block text-xs font-semibold text-slate-700">{label} *</label>
        {canAdd && (
          <div className="flex items-center gap-2">
            {mode === 'select' && selected?.id && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTarget(selected);
                    setInputName(selected.name);
                    setDropdownOpen(false);
                    setMode('edit');
                  }}
                  title={`Edit selected ${label}`}
                  className="text-slate-500 hover:text-blue-600"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={Number(selected.usage_count || 0) > 0}
                  onClick={() => handleDelete(selected)}
                  title={
                    Number(selected.usage_count || 0) > 0
                      ? `In use by ${selected.usage_count} item(s)`
                      : `Delete selected ${label}`
                  }
                  className="text-slate-500 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setDropdownOpen(false);
                if (mode === 'select') {
                  setEditingTarget(null);
                  setInputName('');
                  setMode('add');
                } else {
                  setEditingTarget(null);
                  setMode('select');
                }
              }}
              className="text-[11px] font-semibold text-blue-600 hover:underline"
            >
              {mode === 'select' ? addLabel : 'Cancel'}
            </button>
          </div>
        )}
      </div>

      {mode !== 'select' ? (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={inputName}
            onChange={(e) => setInputName(e.target.value)}
            placeholder={mode === 'edit' ? `Rename ${label}` : placeholder}
            className="flex-1 px-2.5 py-2 text-xs border border-blue-400 rounded-lg focus:outline-none"
          />
          <button
            type="button"
            onClick={mode === 'edit' ? handleEdit : handleAdd}
            className="px-3 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            {mode === 'edit' ? 'Save' : 'Add'}
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white flex items-center justify-between text-left hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <span className="truncate text-slate-900">{displayLabel}</span>
            <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 right-0 mt-1 z-50 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                {allowCustomFallback && value !== '' && !items.some((t) => String(t.code) === String(value)) && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(String(value));
                      setDropdownOpen(false);
                    }}
                    className="w-full px-3 py-2 text-xs text-left flex items-center justify-between bg-blue-50 text-blue-700 font-semibold"
                  >
                    <span>{customLabel ? customLabel(value) : String(value)}</span>
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
                {items.map((t) => {
                  const isSelected = String(t.code) === String(value);
                  const inUse = Number(t.usage_count || 0) > 0;
                  return (
                    <div
                      key={t.code}
                      className={`flex items-center justify-between px-3 py-2 text-xs ${isSelected ? 'bg-blue-50 text-blue-800 font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onChange(t.code);
                          setDropdownOpen(false);
                        }}
                        className="flex-1 text-left flex items-center gap-1.5 truncate pr-2"
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                        <span className="truncate">{t.name}</span>
                      </button>
                      {canAdd && t.id && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingTarget(t);
                              setInputName(t.name);
                              setDropdownOpen(false);
                              setMode('edit');
                            }}
                            title={`Edit ${t.name}`}
                            className="p-1 rounded hover:bg-blue-100 text-slate-500 hover:text-blue-700"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={inUse}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(t);
                            }}
                            title={inUse ? `In use by ${t.usage_count} item(s)` : `Delete ${t.name}`}
                            className="p-1 rounded hover:bg-rose-100 text-rose-500 disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {canAdd && (
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    setEditingTarget(null);
                    setInputName('');
                    setMode('add');
                  }}
                  className="w-full px-3 py-2 text-xs font-semibold text-blue-600 bg-slate-50 hover:bg-blue-50 border-t border-slate-200 flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> {addLabel}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ManageLookupModal({ open, onClose, onChanged, endpoint, dataKey, title, placeholder }) {
  const [items, setItems] = useState([]);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const load = async () => {
    const res = await api.get(endpoint);
    setItems(res.data[dataKey] || []);
  };

  useEffect(() => {
    if (open) load();
  }, [open]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await api.post(endpoint, { name: newName.trim() });
      setNewName('');
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add');
    }
  };

  const handleUpdate = async (id) => {
    if (!editingName.trim()) return;
    try {
      await api.put(`${endpoint}/${id}`, { name: editingName.trim() });
      setEditingId(null);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update');
    }
  };

  const handleDelete = async (t) => {
    if (!confirm(`Delete "${t.name}"?`)) return;
    try {
      await api.delete(`${endpoint}/${t.id}`);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      alert(err.response?.data?.message || 'Cannot delete');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-lg">
      <div className="space-y-4">
        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={placeholder}
            className="flex-1 px-3 py-2 text-xs border rounded-lg"
          />
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">
            + Add
          </button>
        </form>

        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2 font-mono text-blue-700">{t.code}</td>
                  <td className="px-3 py-2">
                    {editingId === t.id ? (
                      <div className="flex gap-1.5">
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="px-2 py-1 text-xs border border-blue-400 rounded flex-1"
                        />
                        <button type="button" onClick={() => handleUpdate(t.id)} className="px-2 py-1 bg-blue-600 text-white rounded text-[11px] font-semibold">Save</button>
                        <button type="button" onClick={() => setEditingId(null)} className="px-2 py-1 border rounded text-[11px]">Cancel</button>
                      </div>
                    ) : (
                      <span className="font-semibold text-slate-900">{t.name}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {Number(t.usage_count || 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">
                          Used ({t.usage_count})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => { setEditingId(t.id); setEditingName(t.name); }}
                        className="p-1 rounded hover:bg-slate-100 text-slate-600"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={Number(t.usage_count || 0) > 0}
                        onClick={() => handleDelete(t)}
                        className="p-1 rounded hover:bg-rose-50 text-rose-500 disabled:opacity-30 disabled:cursor-not-allowed"
                        title={Number(t.usage_count || 0) > 0 ? 'Cannot delete: currently in use' : 'Delete'}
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
    </Modal>
  );
}

export function LocationTypeSelect(props) {
  return (
    <DynamicLookupSelect
      {...props}
      endpoint="/settings/location-types"
      dataKey="types"
      label="Type"
      addLabel="+ New Type"
      placeholder="e.g. Service Center"
      defaults={[
        { id: 1, code: 'warehouse', name: 'Export Warehouse' },
        { id: 2, code: 'mining_area', name: 'Mining Area' },
        { id: 3, code: 'india_hub', name: 'India Hub' }
      ]}
    />
  );
}

export function ManageLocationTypesModal(props) {
  return (
    <ManageLookupModal
      {...props}
      endpoint="/settings/location-types"
      dataKey="types"
      title="Manage Location Types"
      placeholder="New Type Name (e.g. Port Yard)"
    />
  );
}

export function ProductCategorySelect(props) {
  return (
    <DynamicLookupSelect
      {...props}
      endpoint="/products/categories"
      dataKey="categories"
      label="Category"
      addLabel="+ New Category"
      placeholder="e.g. Accessories"
      defaults={[
        { id: 1, code: 'vehicle', name: 'Vehicle' },
        { id: 2, code: 'part', name: 'Vehicle Part' }
      ]}
    />
  );
}

export function ManageProductCategoriesModal(props) {
  return (
    <ManageLookupModal
      {...props}
      endpoint="/products/categories"
      dataKey="categories"
      title="Manage Product Categories"
      placeholder="New Category Name (e.g. Lubricants)"
    />
  );
}

export function ProductUnitSelect(props) {
  return (
    <DynamicLookupSelect
      {...props}
      endpoint="/products/units"
      dataKey="units"
      label="Unit"
      addLabel="+ New Unit"
      placeholder="e.g. carton / roll"
      defaults={[
        { id: 1, code: 'unit', name: 'Unit' },
        { id: 2, code: 'pcs', name: 'Pieces (pcs)' },
        { id: 3, code: 'set', name: 'Set' },
        { id: 4, code: 'box', name: 'Box' },
        { id: 5, code: 'kg', name: 'Kilogram (kg)' },
        { id: 6, code: 'liter', name: 'Liter' }
      ]}
    />
  );
}

export function ManageProductUnitsModal(props) {
  return (
    <ManageLookupModal
      {...props}
      endpoint="/products/units"
      dataKey="units"
      title="Manage Units"
      placeholder="New Unit Name (e.g. Carton)"
    />
  );
}

export function GstRateSelect(props) {
  return (
    <DynamicLookupSelect
      {...props}
      endpoint="/settings/gst-rates"
      dataKey="gstRates"
      label={props.label || 'GST % (All Items)'}
      addLabel="+ New GST %"
      placeholder="e.g. 13 or 18%"
      allowCustomFallback
      customLabel={(v) => (v === 'mixed' ? 'Mixed (Per Item)' : `${v}% (Custom)`)}
      defaults={[
        { id: 1, code: '0', name: '0%', rate: 0 },
        { id: 2, code: '5', name: '5%', rate: 5 },
        { id: 3, code: '12', name: '12%', rate: 12 },
        { id: 4, code: '18', name: '18%', rate: 18 },
        { id: 5, code: '28', name: '28%', rate: 28 }
      ]}
    />
  );
}

export function ManageGstRatesModal(props) {
  return (
    <ManageLookupModal
      {...props}
      endpoint="/settings/gst-rates"
      dataKey="gstRates"
      title="Manage Dynamic GST Rates"
      placeholder="New GST % (e.g. 13 or 13%)"
    />
  );
}

export function ExpenseScopeSelect(props) {
  return (
    <DynamicLookupSelect
      {...props}
      endpoint="/expenses/scopes"
      dataKey="scopes"
      label={props.label || 'Scope'}
      addLabel="+ New Scope"
      placeholder="e.g. Driver / Local Transport"
      defaults={[
        { id: 1, code: 'purchase', name: 'Purchase' },
        { id: 2, code: 'export', name: 'Export' },
        { id: 3, code: 'transfer', name: 'Transfer' },
        { id: 4, code: 'general', name: 'General' }
      ]}
    />
  );
}

export function ManageExpenseScopesModal(props) {
  return (
    <ManageLookupModal
      {...props}
      endpoint="/expenses/scopes"
      dataKey="scopes"
      title="Manage Expense Scopes"
      placeholder="New Scope Name (e.g. Site Operations)"
    />
  );
}

export function QuickLocationModal({ open, onClose, defaultType = 'warehouse', onCreated }) {
  const [form, setForm] = useState({
    code: '', name: '', type: defaultType, country: '', city: '', currency: 'USD', manager_name: '', phone: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/settings/locations', form);
      const createdId = res.data.id;
      setForm({ code: '', name: '', type: defaultType, country: '', city: '', currency: 'USD', manager_name: '', phone: '' });
      onClose();
      if (onCreated) onCreated(createdId);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add location');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Add Warehouse / Location" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Code *</label>
            <input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder="WH-1 / MINE-1" />
          </div>
          <LocationTypeSelect
            value={form.type}
            onChange={(val) => setForm((f) => ({ ...f, type: val }))}
          />
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Location Name *</label>
            <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Country</label>
            <input value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">City</label>
            <input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Currency</label>
            <input value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Manager</label>
            <input value={form.manager_name} onChange={(e) => setForm((f) => ({ ...f, manager_name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Phone</label>
            <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Add Location</button>
        </div>
      </form>
    </Modal>
  );
}

export function QuickProductModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState({
    sku: '', name: '', category: 'vehicle', vehicle_model: '', compatible_models: '',
    unit: 'unit', requires_serial: true, unit_cost: 0, currency: 'INR', default_min_stock: 2
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/products', form);
      const createdId = res.data.id;
      setForm({
        sku: '', name: '', category: 'vehicle', vehicle_model: '', compatible_models: '',
        unit: 'unit', requires_serial: true, unit_cost: 0, currency: 'INR', default_min_stock: 2
      });
      onClose();
      if (onCreated) onCreated(createdId);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add product');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Add Product" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">SKU *</label>
            <input required value={form.sku} onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder="VEH-... or PRT-..." />
          </div>
          <ProductCategorySelect
            value={form.category}
            onChange={(cat) =>
              setForm((f) => ({
                ...f,
                category: cat,
                unit: cat === 'vehicle' ? 'unit' : 'pcs',
                requires_serial: cat === 'vehicle'
              }))
            }
          />
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Product Name *</label>
            <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Vehicle Model</label>
            <input value={form.vehicle_model} onChange={(e) => setForm((f) => ({ ...f, vehicle_model: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder="e.g. Core 200" />
          </div>
          <ProductUnitSelect
            value={form.unit}
            onChange={(val) => setForm((f) => ({ ...f, unit: val }))}
          />
          <div>
            <label className="block text-xs font-semibold mb-1">Base Cost (INR)</label>
            <input type="number" value={form.unit_cost} onChange={(e) => setForm((f) => ({ ...f, unit_cost: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Min Stock Alert</label>
            <input type="number" value={form.default_min_stock} onChange={(e) => setForm((f) => ({ ...f, default_min_stock: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Add Product</button>
        </div>
      </form>
    </Modal>
  );
}

export function QuickSupplierModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState({ code: '', name: '', contact_person: '', phone: '', email: '', country: 'India', currency: 'INR' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/suppliers', form);
      const createdId = res.data.id;
      setForm({ code: '', name: '', contact_person: '', phone: '', email: '', country: 'India', currency: 'INR' });
      onClose();
      if (onCreated) onCreated(createdId);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add supplier');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Add Supplier" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Code *</label>
            <input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder="SUP-01" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Supplier Name *</label>
            <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Contact Person</label>
            <input value={form.contact_person} onChange={(e) => setForm((f) => ({ ...f, contact_person: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Phone</label>
            <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Country</label>
            <input value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Currency</label>
            <input value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Add Supplier</button>
        </div>
      </form>
    </Modal>
  );
}

export function QuickExpenseCategoryModal({ open, onClose, defaultScope = 'export', onCreated }) {
  const [form, setForm] = useState({ code: '', name: '', expense_scope: defaultScope });

  useEffect(() => {
    if (open) {
      setForm((f) => ({ ...f, expense_scope: defaultScope }));
    }
  }, [open, defaultScope]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/expenses/categories', form);
      const createdId = res.data.id;
      setForm({ code: '', name: '', expense_scope: defaultScope });
      onClose();
      if (onCreated) onCreated(createdId);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add category');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Add Expense Category" maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs font-semibold mb-1">Code *</label>
          <input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder="EXP-NEW" />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Category Name *</label>
          <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
        </div>
        <ExpenseScopeSelect
          value={form.expense_scope}
          onChange={(val) => setForm((f) => ({ ...f, expense_scope: val }))}
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Add Category</button>
        </div>
      </form>
    </Modal>
  );
}
