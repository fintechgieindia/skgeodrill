import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Users, Sliders, Tag, ShieldCheck, Plus, Save, Edit2, Trash2, Building2, Upload, X, Mail, Eye, EyeOff, Send, CheckCircle2, Palette, RotateCcw, BellRing, FileSpreadsheet, FileText, ListPlus } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import {
  CUSTOM_FIELD_MODULE_OPTIONS,
  CUSTOM_FIELD_TYPE_OPTIONS,
  useCustomFields,
  CustomFieldInputs,
  formatCustomFieldValue
} from '../components/CustomFields';
import { QuickLocationModal, LocationTypeSelect, ManageLocationTypesModal, ExpenseScopeSelect, ManageExpenseScopesModal, CountrySelect, applyCountryPhoneCode, normalizeOptionalPhone } from '../components/QuickAddModals';
import { useBulkSelect, BulkActionBar } from '../components/BulkSelect';
import {
  MODULE_GROUPS,
  ALL_MODULE_KEYS,
  WAREHOUSE_DEFAULT_MODULES,
  getEffectiveModuleKeys,
  hasGlobalDataScope
} from '../utils/permissions';
import { formatDate, formatDateTime, downloadCSV, downloadPDF, isLightHexColor, normalizeHexInput } from '../utils/format';

const EMPTY_LOCATION = { code: '', name: '', type: 'warehouse', country: '', city: '', currency: 'USD', manager_name: '', phone: '', custom_fields: {} };

export function LocationsSettings() {
  const { fields: locCustomFields, tableFields: locTableCustomFields } = useCustomFields('locations');
  const [locations, setLocations] = useState([]);
  const locBulk = useBulkSelect(locations);
  const [open, setOpen] = useState(false);
  const [typesModalOpen, setTypesModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(EMPTY_LOCATION);

  const load = () => api.get('/settings/locations').then((r) => setLocations(r.data.locations || []));
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_LOCATION);
    setOpen(true);
  };

  const openEdit = (loc) => {
    setEditing(loc);
    setForm({
      code: loc.code,
      name: loc.name,
      type: loc.type,
      country: loc.country || '',
      city: loc.city || '',
      currency: loc.currency || 'USD',
      manager_name: loc.manager_name || '',
      phone: loc.phone || '',
      custom_fields: loc.custom_fields || {}
    });
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form, phone: normalizeOptionalPhone(form.phone) };
      if (editing) {
        await api.put(`/settings/locations/${editing.id}`, payload);
      } else {
        await api.post('/settings/locations', payload);
      }
      setOpen(false);
      setEditing(null);
      setForm(EMPTY_LOCATION);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save location');
    }
  };

  const toggleActive = async (loc) => {
    await api.put(`/settings/locations/${loc.id}`, { is_active: !loc.is_active });
    load();
  };

  const handleDelete = async (loc) => {
    if (!confirm(`Delete ${loc.name}?`)) return;
    try {
      const res = await api.delete(`/settings/locations/${loc.id}`);
      setNotice(res.data?.message || 'Location deleted.');
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Cannot delete location');
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-bold ml-3">×</button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-blue-600" /> Warehouses & Mining Areas
          </h1>
          <p className="text-xs text-slate-500">Dynamically add, edit, activate/deactivate or remove India Hub, Export Warehouses & Mining Sites.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setTypesModalOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <Tag className="w-4 h-4" /> Manage Types
          </button>
          <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">
            <Plus className="w-4 h-4" /> Add Warehouse / Location
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={locBulk.selectedCount}
        totalSelectable={locBulk.selectableIds.length}
        allSelected={locBulk.allSelected}
        onToggleAll={locBulk.toggleAll}
        onClear={locBulk.clearSelection}
        deleting={locBulk.deleting}
        itemLabel="location"
        onDelete={() =>
          locBulk.runBulkDelete({
            itemLabel: 'location',
            deleteOne: (id) => api.delete(`/settings/locations/${id}`),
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
                    checked={locBulk.allSelected}
                    onChange={locBulk.toggleAll}
                    aria-label="Select all locations"
                    className="rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Country / City</th>
                <th className="px-4 py-3">Currency</th>
                <th className="px-4 py-3">Manager</th>
                <th className="px-4 py-3">Phone</th>
                {locTableCustomFields.map((cf) => (
                  <th key={cf.id} className="px-4 py-3 whitespace-nowrap">{cf.label}</th>
                ))}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {locations.map((l) => (
                <tr key={l.id} className={locBulk.isSelected(l.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                  <td className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={locBulk.isSelected(l.id)}
                      onChange={() => locBulk.toggleOne(l.id)}
                      aria-label={`Select ${l.name}`}
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{l.code}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{l.name}</td>
                  <td className="px-4 py-3 capitalize">{l.type.replace('_', ' ')}</td>
                  <td className="px-4 py-3">{[l.city, l.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-4 py-3 font-medium">{l.currency}</td>
                  <td className="px-4 py-3">{l.manager_name || '—'}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{l.phone || '—'}</td>
                  {locTableCustomFields.map((cf) => (
                    <td key={cf.id} className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatCustomFieldValue(cf, l.custom_fields)}
                    </td>
                  ))}
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${l.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {l.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(l)} title="Edit" className="p-1.5 rounded hover:bg-slate-100 text-slate-600">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => toggleActive(l)} className="px-2 py-1 border rounded text-[11px] hover:bg-slate-100">
                        {l.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button type="button" onClick={() => handleDelete(l)} title="Delete" className="p-1.5 rounded hover:bg-rose-50 text-rose-500">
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

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit Location — ${editing.code}` : 'Add Warehouse / Mining Area'}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Code *</label>
              <input required disabled={!!editing} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg disabled:bg-slate-100" placeholder="WH-1 or MINE-1" />
            </div>
            <LocationTypeSelect
              value={form.type}
              onChange={(val) => setForm((f) => ({ ...f, type: val }))}
            />
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Location Name *</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder="e.g. Warehouse 1 - Dubai" />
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
              <label className="block text-xs font-semibold mb-1">City</label>
              <input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Currency <span className="font-normal text-slate-400">(Auto)</span></label>
              <input value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} className="w-full px-3 py-2 text-sm border rounded-lg uppercase" placeholder="INR / GHS / USD" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Manager Name</label>
              <input value={form.manager_name} onChange={(e) => setForm((f) => ({ ...f, manager_name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
          </div>
          <CustomFieldInputs
            fields={locCustomFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((f) => ({ ...f, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">{editing ? 'Update Location' : 'Save Location'}</button>
          </div>
        </form>
      </Modal>

      <ManageLocationTypesModal
        open={typesModalOpen}
        onClose={() => setTypesModalOpen(false)}
        onChanged={load}
      />
    </div>
  );
}

const ALL_MODULES_FLAT = MODULE_GROUPS.flatMap((g) => g.modules);

export function UsersRolesSettings() {
  const { fields: userCustomFields, tableFields: userTableFields } = useCustomFields('users');
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [locations, setLocations] = useState([]);
  const [activeTab, setActiveTab] = useState('roles'); // 'roles' | 'users'
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [quickLocOpen, setQuickLocOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role_id: '3', location_id: '', phone: '', custom_fields: {} });
  const [roleForm, setRoleForm] = useState({ code: '', name: '', description: '', permissions: WAREHOUSE_DEFAULT_MODULES });

  const load = async () => {
    const [uRes, rRes, lRes] = await Promise.all([
      api.get('/settings/users'),
      api.get('/settings/roles'),
      api.get('/settings/locations', { params: { active_only: 'true' } })
    ]);
    const loadedRoles = rRes.data.roles || [];
    setUsers(uRes.data.users || []);
    setRoles(loadedRoles);
    setLocations(lRes.data.locations || []);
    setSelectedRoleId((prev) => (prev && loadedRoles.some((r) => r.id === prev) ? prev : loadedRoles[0]?.id || null));
  };
  useEffect(() => { load(); }, []);

  const openNewRole = () => {
    setEditingRole(null);
    setRoleForm({ code: '', name: '', description: '', permissions: [...WAREHOUSE_DEFAULT_MODULES] });
    setRoleOpen(true);
  };

  const openEditRole = (r) => {
    setEditingRole(r);
    setRoleForm({
      code: r.code,
      name: r.name,
      description: r.description || '',
      permissions: getEffectiveModuleKeys(r)
    });
    setRoleOpen(true);
  };

  const toggleRolePerm = (permKey) => {
    setRoleForm((f) => {
      const exists = f.permissions.includes(permKey);
      return {
        ...f,
        permissions: exists ? f.permissions.filter((p) => p !== permKey) : [...f.permissions, permKey]
      };
    });
  };

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', email: '', password: '', role_id: '3', location_id: '', phone: '', custom_fields: {} });
    setOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      role_id: String(u.role_id),
      location_id: u.location_id ? String(u.location_id) : '',
      phone: u.phone || '',
      custom_fields: u.custom_fields || {}
    });
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/settings/users/${editing.id}`, form);
      } else {
        await api.post('/settings/users', form);
      }
      setOpen(false);
      setEditing(null);
      setForm({ name: '', email: '', password: '', role_id: '3', location_id: '', phone: '', custom_fields: {} });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save user');
    }
  };

  const toggleActive = async (u) => {
    await api.put(`/settings/users/${u.id}`, { is_active: !u.is_active, location_id: u.location_id });
    load();
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || roles[0] || null;
  const filteredUsers = roleFilter ? users.filter((u) => String(u.role_id) === String(roleFilter)) : users;
  const usersBulk = useBulkSelect(filteredUsers, {
    isSelectable: (u) => u.role_code !== 'owner'
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" /> Users, Roles & Permissions
          </h1>
          <p className="text-xs text-slate-500">View all existing Roles &amp; Permissions separately or manage assigned User accounts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={openNewRole} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <Plus className="w-4 h-4" /> Add Role
          </button>
          <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">
            <Plus className="w-4 h-4" /> Add User
          </button>
        </div>
      </div>

      {/* Separate Roles / Users Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('roles')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold transition ${
              activeTab === 'roles' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Roles ({roles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold transition ${
              activeTab === 'users' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Users ({users.length})
          </button>
        </div>

        {activeTab === 'users' && (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        )}
      </div>

      {activeTab === 'roles' ? (
        <div className="space-y-5">
          {/* Separate Roles List Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">S.No</th>
                  <th className="px-4 py-3">Role Name</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-center">Users</th>
                  <th className="px-4 py-3">Permissions Summary</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roles.map((r, idx) => {
                  const isSelected = selectedRole?.id === r.id;
                  const effectiveKeys = getEffectiveModuleKeys(r).filter((k) => k.startsWith('mod:'));
                  const isGlobal = r.code === 'owner' || hasGlobalDataScope({ role_code: r.code, permissions: r.permissions });
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRoleId(r.id)}
                      className={`cursor-pointer transition ${isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="px-4 py-3 text-center text-slate-500 font-medium">{idx + 1}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">{r.name}</td>
                      <td className="px-4 py-3 font-mono text-blue-700">{r.code}</td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{r.description || '—'}</div>
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-semibold ${isGlobal ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                          {isGlobal ? 'Global (All Locations)' : 'Assigned Warehouse Only'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                          {r.user_count ?? users.filter((u) => u.role_id === r.id).length}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {r.code === 'owner' ? (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                            All Modules ({ALL_MODULE_KEYS.length})
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {effectiveKeys.slice(0, 3).map((k) => {
                              const mod = ALL_MODULES_FLAT.find((m) => m.key === k);
                              return (
                                <span key={k} className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-medium">
                                  {mod ? mod.label : k}
                                </span>
                              );
                            })}
                            {effectiveKeys.length > 3 && (
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                +{effectiveKeys.length - 3} more
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditRole(r)}
                            className="p-1.5 rounded hover:bg-blue-100 text-blue-600"
                            title="Edit Role & Permissions"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {!['owner', 'india_manager', 'warehouse_manager'].includes(r.code) && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm(`Delete role ${r.name}?`)) return;
                                try {
                                  await api.delete(`/settings/roles/${r.id}`);
                                  load();
                                } catch (err) {
                                  alert(err.response?.data?.message || 'Failed to delete role');
                                }
                              }}
                              className="p-1.5 rounded hover:bg-rose-50 text-rose-500"
                              title="Delete Role"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Selected Role Details Panel */}
          {selectedRole && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {selectedRole.name} <span className="font-mono text-xs text-blue-600 ml-1">({selectedRole.code})</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedRole.description || 'No description provided.'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilter(String(selectedRole.id));
                      setActiveTab('users');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View Users ({selectedRole.user_count ?? users.filter((u) => u.role_id === selectedRole.id).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditRole(selectedRole)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit Permissions
                  </button>
                </div>
              </div>

              <div>
                {(() => {
                  const grantedMods = getEffectiveModuleKeys(selectedRole).filter((k) => k.startsWith('mod:'));
                  const isGlobal = selectedRole.code === 'owner' || hasGlobalDataScope({ role_code: selectedRole.code, permissions: selectedRole.permissions });
                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-3 mb-3">
                        <span className="text-xs font-semibold text-slate-700">
                          Visible Modules ({grantedMods.length} / {ALL_MODULE_KEYS.length}):
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${isGlobal ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                          {isGlobal ? 'Data Scope: Global (All Locations)' : 'Data Scope: Assigned Warehouse Only'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {grantedMods.map((k) => {
                          const mod = ALL_MODULES_FLAT.find((m) => m.key === k);
                          return (
                            <span key={k} className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800">
                              {mod ? mod.label : k}
                            </span>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={usersBulk.selectedCount}
            totalSelectable={usersBulk.selectableIds.length}
            allSelected={usersBulk.allSelected}
            onToggleAll={usersBulk.toggleAll}
            onClear={usersBulk.clearSelection}
            deleting={usersBulk.deleting}
            itemLabel="user"
            onDelete={() =>
              usersBulk.runBulkDelete({
                itemLabel: 'user',
                deleteOne: (id) => api.delete(`/settings/users/${id}`),
                onAfter: load
              })
            }
          />
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-3 py-3 text-center w-10">
                  <input
                    type="checkbox"
                    checked={usersBulk.allSelected}
                    onChange={usersBulk.toggleAll}
                    disabled={usersBulk.selectableIds.length === 0}
                    aria-label="Select all users"
                    className="rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="px-4 py-3 w-12 text-center">S.No</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Assigned Location</th>
                <th className="px-4 py-3">Status</th>
                {userTableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u, idx) => (
                <tr key={u.id} className={usersBulk.isSelected(u.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                  <td className="px-3 py-3 text-center">
                    {u.role_code !== 'owner' ? (
                      <input
                        type="checkbox"
                        checked={usersBulk.isSelected(u.id)}
                        onChange={() => usersBulk.toggleOne(u.id)}
                        aria-label={`Select ${u.email}`}
                        className="rounded border-slate-300 text-blue-600"
                      />
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-center text-slate-500 font-medium">{idx + 1}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3"><StatusBadge status={u.role_code} label={u.role_name} /></td>
                  <td className="px-4 py-3">{u.location_name || 'Global'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  {userTableFields.map((f) => (
                    <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, u.custom_fields)}</td>
                  ))}
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(u)} className="p-1.5 rounded hover:bg-slate-100 text-slate-600" title="Edit User">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => toggleActive(u)} className="px-2.5 py-1 border rounded text-[11px] hover:bg-slate-100">
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      {u.role_code !== 'owner' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Delete user ${u.email}?`)) return;
                            try {
                              await api.delete(`/settings/users/${u.id}`);
                              load();
                            } catch (err) {
                              alert(err.response?.data?.message || 'Failed to delete user');
                            }
                          }}
                          className="p-1.5 rounded hover:bg-rose-50 text-rose-500"
                          title="Delete User"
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
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit User — ${editing.email}` : 'Create User Account'}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name *</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Username / Email *</label>
              <input type="email" required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{editing ? 'New Password (optional)' : 'Password *'}</label>
              <input type="password" required={!editing} minLength={6} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" placeholder={editing ? 'Leave blank to keep current' : ''} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Role *</label>
              <select value={form.role_id} onChange={(e) => setForm((f) => ({ ...f, role_id: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg">
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold">Assigned Warehouse / Location *</label>
                <button type="button" onClick={() => setQuickLocOpen(true)} className="text-[11px] font-semibold text-blue-600 hover:underline">+ New Warehouse / Location</button>
              </div>
              <select required value={form.location_id} onChange={(e) => setForm((f) => ({ ...f, location_id: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg">
                <option value="">Select Location</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                If this user&apos;s role is warehouse-scoped, they will ONLY view &amp; manage data for this assigned location.
              </p>
            </div>
          </div>
          <CustomFieldInputs
            fields={userCustomFields}
            values={form.custom_fields}
            onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">{editing ? 'Update User' : 'Create User'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={roleOpen}
        onClose={() => { setRoleOpen(false); setEditingRole(null); }}
        title={editingRole ? `Edit Role & Module Permissions — ${editingRole.name}` : 'Create Role with Module Permissions'}
        maxWidth="max-w-3xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const finalPerms = editingRole?.code === 'owner'
                ? ['*']
                : roleForm.permissions.filter((p) => p !== '*');
              if (editingRole?.code !== 'owner' && !finalPerms.some((p) => p.startsWith('mod:'))) {
                alert('Please select at least one module for this role.');
                return;
              }
              const payload = { ...roleForm, permissions: finalPerms };
              if (editingRole) {
                await api.put(`/settings/roles/${editingRole.id}`, payload);
              } else {
                await api.post('/settings/roles', payload);
              }
              setRoleOpen(false);
              setEditingRole(null);
              setRoleForm({ code: '', name: '', description: '', permissions: [...WAREHOUSE_DEFAULT_MODULES] });
              load();
            } catch (err) {
              alert(err.response?.data?.message || 'Failed to save role');
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Role Code *</label>
              <input
                required
                disabled={!!editingRole}
                value={roleForm.code}
                onChange={(e) => setRoleForm((f) => ({ ...f, code: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg disabled:bg-slate-100"
                placeholder="e.g. ghana_manager"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Role Name *</label>
              <input
                required
                value={roleForm.name}
                onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
                placeholder="e.g. Ghana Warehouse Manager"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <input
                value={roleForm.description}
                onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 text-sm border rounded-lg"
                placeholder="Role responsibilities"
              />
            </div>
          </div>

          {editingRole?.code === 'owner' ? (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800 font-medium">
              Admin always has Full Global Access to all modules and all warehouse locations.
            </div>
          ) : (
            <>
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={roleForm.permissions.includes('scope:global')}
                    onChange={() => toggleRolePerm('scope:global')}
                    className="rounded border-amber-400 text-blue-600"
                  />
                  <span>Global Access (All Locations) — leave unchecked to restrict user ONLY to their assigned warehouse</span>
                </label>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold text-slate-800">
                    Allowed Modules (Only checked modules appear for this role):
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setRoleForm((f) => ({ ...f, permissions: [...new Set([...(f.permissions.includes('scope:global') ? ['scope:global'] : []), ...ALL_MODULE_KEYS])] }))}
                      className="px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100"
                    >
                      Select All Modules
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoleForm((f) => ({ ...f, permissions: [...WAREHOUSE_DEFAULT_MODULES] }))}
                      className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                    >
                      Warehouse Preset
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoleForm((f) => ({ ...f, permissions: [] }))}
                      className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
                  {MODULE_GROUPS.map((grp) => (
                    <div key={grp.group} className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                        {grp.group}
                      </div>
                      <div className="space-y-1.5">
                        {grp.modules.map((mod) => (
                          <label key={mod.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:text-slate-900">
                            <input
                              type="checkbox"
                              checked={roleForm.permissions.includes(mod.key)}
                              onChange={() => toggleRolePerm(mod.key)}
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <span>{mod.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setRoleOpen(false); setEditingRole(null); }} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              {editingRole ? 'Update Role & Permissions' : 'Create Role'}
            </button>
          </div>
        </form>
      </Modal>

      <QuickLocationModal
        open={quickLocOpen}
        onClose={() => setQuickLocOpen(false)}
        onCreated={async (id) => {
          await load();
          if (id) setForm((f) => ({ ...f, location_id: String(id) }));
        }}
      />
    </div>
  );
}

export function RulesSettings() {
  const [settings, setSettings] = useState([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/settings/system').then((r) => setSettings(r.data.settings || []));
  }, []);

  const updateVal = (key, val) => {
    setSettings((prev) => prev.map((s) => (s.setting_key === key ? { ...s, setting_value: val } : s)));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    await api.put('/settings/system', { settings });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Sliders className="w-5 h-5 text-blue-600" /> Product, Inventory & Transfer Rules
        </h1>
        <p className="text-xs text-slate-500">Configure serial tracking, two-step confirmation, approval workflows & document prefixes.</p>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        {settings.map((s) => {
          const isBool = s.setting_value === 'true' || s.setting_value === 'false';
          return (
            <div key={s.setting_key} className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100 last:border-0">
              <div>
                <div className="text-xs font-bold text-slate-800 font-mono">{s.setting_key}</div>
                <div className="text-xs text-slate-500">{s.description}</div>
              </div>
              {isBool ? (
                <select
                  value={s.setting_value}
                  onChange={(e) => updateVal(s.setting_key, e.target.value)}
                  className="px-3 py-1.5 text-xs border rounded-lg bg-white font-semibold"
                >
                  <option value="true">Enabled (true)</option>
                  <option value="false">Disabled (false)</option>
                </select>
              ) : (
                <input
                  type="text"
                  value={s.setting_value}
                  onChange={(e) => updateVal(s.setting_key, e.target.value)}
                  className="px-3 py-1.5 text-xs border rounded-lg w-40 font-mono"
                />
              )}
            </div>
          );
        })}

        <div className="flex items-center justify-end gap-3 pt-2">
          {saved && <span className="text-xs font-semibold text-emerald-600">Settings saved!</span>}
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">
            <Save className="w-4 h-4" /> Save Rules
          </button>
        </div>
      </form>
    </div>
  );
}

export function ExpenseCategoriesSettings() {
  const { fields: catCustomFields, tableFields: catTableFields } = useCustomFields('expense_categories');
  const [cats, setCats] = useState([]);
  const catBulk = useBulkSelect(cats);
  const [scopesOpen, setScopesOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', expense_scope: 'export', custom_fields: {} });
  const [form, setForm] = useState({ code: '', name: '', expense_scope: 'export', custom_fields: {} });

  const load = () => api.get('/expenses/categories').then((r) => setCats(r.data.categories || []));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await api.post('/expenses/categories', form);
      setForm({ code: '', name: '', expense_scope: 'export', custom_fields: {} });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add category');
    }
  };

  const handleUpdateCat = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/expenses/categories/${editingCat.id}`, editForm);
      setEditingCat(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update category');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Tag className="w-5 h-5 text-blue-600" /> Expense Categories
          </h1>
          <p className="text-xs text-slate-500">Manage Purchase, Export Freight, Customs & Transfer expense classifications.</p>
        </div>
        <button
          type="button"
          onClick={() => setScopesOpen(true)}
          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
        >
          Manage Scopes
        </button>
      </div>

      <form onSubmit={handleAdd} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Code *</label>
            <input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="Code (e.g. EXP-TAX)" className="w-full px-3 py-2 text-xs border rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category Name *</label>
            <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Category Name" className="w-full px-3 py-2 text-xs border rounded-lg" />
          </div>
          <ExpenseScopeSelect
            value={form.expense_scope}
            onChange={(val) => setForm((f) => ({ ...f, expense_scope: val }))}
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">+ Add Category</button>
        </div>
        <CustomFieldInputs
          fields={catCustomFields}
          values={form.custom_fields}
          onChange={(cf) => setForm((prev) => ({ ...prev, custom_fields: cf }))}
        />
      </form>

      <BulkActionBar
        selectedCount={catBulk.selectedCount}
        totalSelectable={catBulk.selectableIds.length}
        allSelected={catBulk.allSelected}
        onToggleAll={catBulk.toggleAll}
        onClear={catBulk.clearSelection}
        deleting={catBulk.deleting}
        itemLabel="category"
        onDelete={() =>
          catBulk.runBulkDelete({
            itemLabel: 'category',
            deleteOne: (id) => api.delete(`/expenses/categories/${id}`),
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
                    checked={catBulk.allSelected}
                    onChange={catBulk.toggleAll}
                    aria-label="Select all categories"
                    className="rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Scope</th>
                {catTableFields.map((f) => (
                  <th key={f.id} className="px-4 py-3">{f.label}</th>
                ))}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cats.map((c) => (
                <tr key={c.id} className={catBulk.isSelected(c.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                  <td className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={catBulk.isSelected(c.id)}
                      onChange={() => catBulk.toggleOne(c.id)}
                      aria-label={`Select ${c.name}`}
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{c.code}</td>
                  <td className="px-4 py-3 font-semibold">{c.name}</td>
                  <td className="px-4 py-3 capitalize">{c.expense_scope}</td>
                  {catTableFields.map((f) => (
                    <td key={f.id} className="px-4 py-3 text-slate-600">{formatCustomFieldValue(f, c.custom_fields)}</td>
                  ))}
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(c);
                          setEditForm({
                            name: c.name || '',
                            expense_scope: c.expense_scope || 'export',
                            custom_fields: c.custom_fields || {}
                          });
                        }}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                        title="Edit Category"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Delete category ${c.name}?`)) return;
                          try {
                            await api.delete(`/expenses/categories/${c.id}`);
                            load();
                          } catch (err) {
                            alert(err.response?.data?.message || 'Failed to delete category');
                          }
                        }}
                        className="p-1.5 rounded hover:bg-rose-50 text-rose-500"
                        title="Delete Category"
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

      <Modal open={!!editingCat} onClose={() => setEditingCat(null)} title={`Edit Category — ${editingCat?.code || ''}`}>
        <form onSubmit={handleUpdateCat} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category Name *</label>
            <input required value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
          </div>
          <ExpenseScopeSelect
            value={editForm.expense_scope}
            onChange={(val) => setEditForm((f) => ({ ...f, expense_scope: val }))}
          />
          <CustomFieldInputs
            fields={catCustomFields}
            values={editForm.custom_fields}
            onChange={(cf) => setEditForm((prev) => ({ ...prev, custom_fields: cf }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingCat(null)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg">Save Changes</button>
          </div>
        </form>
      </Modal>

      <ManageExpenseScopesModal
        open={scopesOpen}
        onClose={() => setScopesOpen(false)}
        onChanged={load}
      />
    </div>
  );
}

const formatAuditEntity = (log) => {
  const type = log?.entity_type || '-';
  return log?.entity_id ? `${type} (ID: ${log.entity_id})` : type;
};

export function AuditLogsSettings() {
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    api.get('/settings/audit-logs').then((r) => setLogs(r.data.logs || []));
  }, []);

  const handleExportCSV = () => {
    if (!logs.length) return;
    downloadCSV(
      'audit_activity_logs.csv',
      logs.map((l, idx) => ({
        s_no: idx + 1,
        date_time: formatDateTime(l.created_at),
        user: l.user_name || '-',
        action: l.action || '-',
        entity: formatAuditEntity(l),
        details: l.details || '-'
      }))
    );
  };

  const handleExportPDF = () => {
    if (!logs.length) return;
    downloadPDF({
      title: 'SK Geo Drill — Audit Activity Logs',
      subtitle: `Generated: ${formatDateTime(new Date().toISOString())} • Total Entries: ${logs.length}`,
      columns: ['S.No', 'Date & Time', 'User', 'Action', 'Entity', 'Details'],
      rows: logs.map((l, idx) => [
        idx + 1,
        formatDateTime(l.created_at),
        l.user_name || '-',
        l.action || '-',
        formatAuditEntity(l),
        l.details || '-'
      ]),
      columnStyles: {
        0: { halign: 'center', cellWidth: 'wrap' },
        1: { cellWidth: 'wrap' },
        2: { cellWidth: 'wrap' },
        3: { cellWidth: 'wrap' },
        4: { cellWidth: 'wrap' }
      },
      filename: 'audit_activity_logs.pdf'
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" /> Audit Activity Logs
          </h1>
          <p className="text-xs text-slate-500">Complete accountability trail across logins, stock changes, dispatches &amp; expenses.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!logs.length}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={!logs.length}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3 text-center w-14">S.No</th>
                <th className="px-4 py-3 whitespace-nowrap">Date &amp; Time</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l, idx) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                  <td className="px-4 py-3 font-semibold whitespace-nowrap">{l.user_name}</td>
                  <td className="px-4 py-3 font-mono text-blue-700 whitespace-nowrap">{l.action}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatAuditEntity(l)}</td>
                  <td className="px-4 py-3 text-slate-600">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const EMPTY_COMPANY_FORM = {
  company_name: 'SK Geo Drill',
  short_name: 'SK',
  tagline: 'Vehicle & Export ERP',
  logo_data: '',
  favicon_data: '',
  email: '',
  phone: '',
  website: '',
  gst_number: '',
  address: '',
  city: '',
  state: '',
  country: 'India',
  postal_code: ''
};

function resizeLogoFile(file, maxDim = 360) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const result = String(reader.result || '');
      if (file.type === 'image/svg+xml' || file.type === 'image/x-icon' || file.type === 'image/vnd.microsoft.icon' || file.size <= 120 * 1024) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(result);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function CompanySettings() {
  const { updateCompany } = useAuth();
  const [form, setForm] = useState(EMPTY_COMPANY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/settings/company')
      .then((res) => {
        const c = res.data?.company;
        if (c) {
          setForm({
            company_name: c.company_name || 'SK Geo Drill',
            short_name: c.short_name || 'SK',
            tagline: c.tagline || '',
            logo_data: c.logo_data || '',
            favicon_data: c.favicon_data || '',
            email: c.email || '',
            phone: c.phone || '',
            website: c.website || '',
            gst_number: c.gst_number || '',
            address: c.address || '',
            city: c.city || '',
            state: c.state || '',
            country: c.country || 'India',
            postal_code: c.postal_code || ''
          });
        }
      })
      .catch((err) => setError(err.response?.data?.message || 'Failed to load company settings'))
      .finally(() => setLoading(false));
  }, []);

  const handleBrandImageChange = (fieldKey, maxDim, label) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(`Please select a valid image file for ${label} (PNG, JPG, WebP, SVG, or ICO).`);
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError(`${label} image must be smaller than 3 MB.`);
      return;
    }
    setError('');
    try {
      const dataUrl = await resizeLogoFile(file, maxDim);
      setForm((f) => ({ ...f, [fieldKey]: dataUrl }));
    } catch (err) {
      setError(err.message || `Could not process ${label.toLowerCase()} image`);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await api.put('/settings/company', {
        ...form,
        phone: normalizeOptionalPhone(form.phone)
      });
      if (res.data?.company) {
        updateCompany(res.data.company);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save company settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-xs text-slate-500">Loading company settings...</div>;
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-blue-600" /> Company Settings & Branding
        </h1>
        <p className="text-xs text-slate-500">
          Set your company name, tagline, logo, and business details. Changes reflect immediately in the Sidebar, Login page, Invoices, and PDF reports.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {/* Logo & Live Sidebar Preview */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-3">
            <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Company Logo</div>
            <div className="flex items-center gap-4">
              {form.logo_data ? (
                <img
                  src={form.logo_data}
                  alt="Company Logo Preview"
                  className="w-16 h-16 rounded-xl object-contain bg-white border border-slate-200 p-1 shadow-xs"
                />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-white text-lg shadow-xs">
                  {form.short_name || 'SK'}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {form.logo_data ? 'Change Logo' : 'Upload Logo'}
                  <input type="file" accept="image/*" onChange={handleBrandImageChange('logo_data', 360, 'Logo')} className="hidden" />
                </label>
                {form.logo_data && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, logo_data: '' }))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Recommended: Square PNG, SVG, or JPG (transparent or white background, max 3 MB).
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Live Sidebar Preview</div>
            <div className="rounded-xl bg-slate-900 px-5 py-4 border border-slate-800 flex items-center gap-3 max-w-xs">
              {form.logo_data ? (
                <img
                  src={form.logo_data}
                  alt="Sidebar Preview"
                  className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shadow-md shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white shadow-md shrink-0 text-xs">
                  {form.short_name || 'SK'}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-bold text-white text-sm tracking-wide truncate">
                  {form.company_name || 'SK Geo Drill'}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {form.tagline || 'Vehicle & Export ERP'}
                </div>
              </div>
            </div>
          </div>

          {/* Separate Browser Tab Favicon Upload & Preview */}
          <div className="md:col-span-2 pt-5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="space-y-3">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Browser Tab Favicon (Separate Icon)</div>
              <div className="flex items-center gap-4">
                {(form.favicon_data || form.logo_data) ? (
                  <img
                    src={form.favicon_data || form.logo_data}
                    alt="Favicon Preview"
                    className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1 shadow-xs"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-600 text-xs">
                    {form.short_name || 'SK'}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {form.favicon_data ? 'Change Favicon' : 'Upload Favicon'}
                    <input type="file" accept="image/*,.ico" onChange={handleBrandImageChange('favicon_data', 128, 'Favicon')} className="hidden" />
                  </label>
                  {form.favicon_data && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, favicon_data: '' }))}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                    >
                      <X className="w-3.5 h-3.5" /> Remove
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Shown in Chrome/Edge browser tab next to page title (recommended 64x64 or 128x128 PNG, SVG, or ICO). If left empty, uses Company Logo automatically.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Browser Tab Preview</div>
              <div className="rounded-t-xl bg-slate-200 px-3 pt-2 max-w-xs border border-slate-300">
                <div className="bg-white rounded-t-lg px-3 py-2 flex items-center gap-2 border border-b-0 border-slate-300 shadow-xs">
                  {(form.favicon_data || form.logo_data) ? (
                    <img
                      src={form.favicon_data || form.logo_data}
                      alt="Tab Icon"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                  ) : (
                    <span className="w-4 h-4 rounded bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                      {(form.short_name || 'SK').slice(0, 2)}
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-700 truncate">
                    {form.company_name || 'SK Geo Drill'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Company Details */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Company Details</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name *</label>
              <input
                required
                type="text"
                value={form.company_name}
                onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. SK Geo Drill"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Short Badge / Initials</label>
              <input
                type="text"
                maxLength={6}
                value={form.short_name}
                onChange={(e) => setForm((f) => ({ ...f, short_name: e.target.value.toUpperCase() }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase font-semibold"
                placeholder="e.g. SK"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sidebar Tagline / Subtitle</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. Vehicle & Export ERP"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Tax Registration No</label>
              <input
                type="text"
                value={form.gst_number}
                onChange={(e) => setForm((f) => ({ ...f, gst_number: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
                placeholder="e.g. 33AAAAA0000A1Z5"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Company Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="info@company.com"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="+91 98765 43210"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Website</label>
              <input
                type="text"
                value={form.website}
                onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="https://example.com"
              />
            </div>
            <CountrySelect
              value={form.country}
              onChange={(country, _autoCurrency, autoPhoneCode) =>
                setForm((f) => ({
                  ...f,
                  country,
                  phone: applyCountryPhoneCode(f.phone, autoPhoneCode)
                }))
              }
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">State / Province</label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. Tamil Nadu"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. Chennai"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Postal / PIN Code</label>
              <input
                type="text"
                value={form.postal_code}
                onChange={(e) => setForm((f) => ({ ...f, postal_code: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. 600001"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Registered Address</label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Street, industrial estate, building details..."
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            {saved && <span className="text-xs font-semibold text-emerald-600">Company settings saved! Sidebar updated.</span>}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Company Settings'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

const SMTP_PRESETS = [
  { label: 'Gmail (587 TLS)', host: 'smtp.gmail.com', port: 587, encryption: 'tls' },
  { label: 'Outlook / M365 (587 TLS)', host: 'smtp.office365.com', port: 587, encryption: 'tls' },
  { label: 'Zoho Mail (465 SSL)', host: 'smtp.zoho.com', port: 465, encryption: 'ssl' },
  { label: 'Zoho India (465 SSL)', host: 'smtp.zoho.in', port: 465, encryption: 'ssl' },
  { label: 'Hostinger (465 SSL)', host: 'smtp.hostinger.com', port: 465, encryption: 'ssl' }
];

export function SmtpSettings() {
  const [form, setForm] = useState({
    is_enabled: false,
    host: '',
    port: 587,
    encryption: 'tls',
    username: '',
    password: '',
    has_password: false,
    from_name: '',
    from_email: '',
    reply_to: ''
  });
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/settings/smtp')
      .then((res) => {
        const s = res.data?.smtp;
        if (s) {
          setForm({
            is_enabled: Boolean(s.is_enabled),
            host: s.host || '',
            port: Number(s.port || 587),
            encryption: s.encryption || 'tls',
            username: s.username || '',
            password: '',
            has_password: Boolean(s.has_password),
            from_name: s.from_name || '',
            from_email: s.from_email || '',
            reply_to: s.reply_to || ''
          });
        }
      })
      .catch((err) => setError(err.response?.data?.message || 'Failed to load SMTP settings'))
      .finally(() => setLoading(false));
  }, []);

  const applyPreset = (p) => {
    setForm((f) => ({
      ...f,
      host: p.host,
      port: p.port,
      encryption: p.encryption
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    setSaving(true);
    try {
      const res = await api.put('/settings/smtp', {
        is_enabled: form.is_enabled,
        host: form.host,
        port: Number(form.port || 587),
        encryption: form.encryption,
        username: form.username,
        password: form.password,
        from_name: form.from_name,
        from_email: form.from_email,
        reply_to: form.reply_to
      });
      if (res.data?.smtp) {
        setForm((f) => ({
          ...f,
          password: '',
          has_password: Boolean(res.data.smtp.has_password)
        }));
      }
      setSavedMsg('SMTP settings saved successfully!');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save SMTP settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setError('');
    setTestResult(null);
    setTesting(true);
    try {
      const res = await api.post('/settings/smtp/test', {
        host: form.host,
        port: Number(form.port || 587),
        encryption: form.encryption,
        username: form.username,
        password: form.password,
        from_name: form.from_name,
        from_email: form.from_email,
        reply_to: form.reply_to,
        test_to: testTo
      });
      setTestResult({ ok: true, message: res.data?.message || 'SMTP verified!' });
    } catch (err) {
      setTestResult({ ok: false, message: err.response?.data?.message || 'SMTP connection failed' });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-xs text-slate-500">Loading SMTP settings...</div>;
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-5 h-5 text-blue-600" /> SMTP / Email Settings
          </h1>
          <p className="text-xs text-slate-500">
            Configure your outgoing SMTP mail server (Gmail, Outlook, Zoho, or custom domain SMTP) and verify connectivity.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 cursor-pointer shadow-2xs">
          <input
            type="checkbox"
            checked={form.is_enabled}
            onChange={(e) => setForm((f) => ({ ...f, is_enabled: e.target.checked }))}
            className="rounded border-slate-300 text-blue-600"
          />
          <span>{form.is_enabled ? 'SMTP Enabled' : 'SMTP Disabled'}</span>
        </label>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Quick Presets */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-600 mr-1">Quick Presets:</span>
        {SMTP_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => applyPreset(p)}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-[11px] font-semibold text-slate-700 transition-colors"
          >
            {p.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              SMTP Host {form.is_enabled && '*'}
            </label>
            <input
              type="text"
              required={form.is_enabled}
              value={form.host}
              onChange={(e) => setForm((f) => ({ ...f, host: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              placeholder="e.g. smtp.gmail.com"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              SMTP Port {form.is_enabled && '*'}
            </label>
            <input
              type="number"
              required={form.is_enabled}
              value={form.port}
              onChange={(e) => setForm((f) => ({ ...f, port: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              placeholder="587"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Encryption</label>
            <select
              value={form.encryption}
              onChange={(e) => setForm((f) => ({ ...f, encryption: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="tls">TLS / STARTTLS (Port 587)</option>
              <option value="ssl">SSL (Port 465)</option>
              <option value="none">None (Port 25)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">SMTP Username</label>
            <input
              type="text"
              value={form.username}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="your-email@company.com"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              SMTP Password / App Password
              {form.has_password && (
                <span className="ml-1.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                  Saved
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                className="w-full px-3 pr-10 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder={form.has_password ? 'Leave blank to keep saved password' : 'Enter SMTP / App Password'}
              />
              <button
                type="button"
                onClick={() => setShowPwd((s) => !s)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">From Name</label>
            <input
              type="text"
              value={form.from_name}
              onChange={(e) => setForm((f) => ({ ...f, from_name: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="e.g. SK Geo Drill ERP"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              From Email {form.is_enabled && '*'}
            </label>
            <input
              type="email"
              required={form.is_enabled}
              value={form.from_email}
              onChange={(e) => setForm((f) => ({ ...f, from_email: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="noreply@company.com"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reply-To Email (Optional)</label>
            <input
              type="email"
              value={form.reply_to}
              onChange={(e) => setForm((f) => ({ ...f, reply_to: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="support@company.com"
            />
          </div>
        </div>

        {/* Test SMTP Section */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="text-xs font-bold text-slate-800">Test SMTP Connection / Send Test Email</div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="Recipient email for test mail (optional — leave blank to verify connection only)"
              className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="button"
              disabled={testing || !form.host}
              onClick={handleTest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" /> {testing ? 'Testing...' : (testTo ? 'Send Test Email' : 'Verify Connection')}
            </button>
          </div>
          {testResult && (
            <div
              className={`p-2.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {testResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
          {savedMsg && <span className="text-xs font-semibold text-emerald-600">{savedMsg}</span>}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save SMTP Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ThemeSettings() {
  const { company, updateCompany } = useAuth();
  const [sidebarColor, setSidebarColor] = useState(company?.sidebar_color || '#0F172A');
  const [accentColor, setAccentColor] = useState(company?.sidebar_accent_color || '#2563EB');
  const [headerColor, setHeaderColor] = useState(company?.header_color || '#FFFFFF');
  const [presets, setPresets] = useState([]);
  const [newPresetName, setNewPresetName] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const loadThemeData = async () => {
    try {
      const [coRes, presetRes] = await Promise.all([
        api.get('/settings/company'),
        api.get('/settings/themes')
      ]);
      const c = coRes.data?.company;
      if (c) {
        setSidebarColor(c.sidebar_color || '#0F172A');
        setAccentColor(c.sidebar_accent_color || '#2563EB');
        setHeaderColor(c.header_color || '#FFFFFF');
      }
      setPresets(presetRes.data?.presets || []);
    } catch {
      // ignore initial fetch error
    }
  };

  useEffect(() => {
    loadThemeData();
  }, []);

  const validSidebar = normalizeHexInput(sidebarColor) || '#0F172A';
  const validAccent = normalizeHexInput(accentColor) || '#2563EB';
  const validHeader = normalizeHexInput(headerColor) || '#FFFFFF';
  const previewIsLight = isLightHexColor(validSidebar);
  const accentIsLight = isLightHexColor(validAccent);
  const headerIsLight = isLightHexColor(validHeader);

  const saveThemeColors = async (sCol, aCol, hCol) => {
    setError('');
    setSavedMsg('');
    const cleanSidebar = normalizeHexInput(sCol);
    const cleanAccent = normalizeHexInput(aCol);
    const cleanHeader = normalizeHexInput(hCol);
    if (!cleanSidebar || !cleanAccent || !cleanHeader) {
      setError('Enter valid hex codes (e.g. #0F172A) or color names (e.g. navy, teal, darkgreen).');
      return;
    }

    setSaving(true);
    try {
      const res = await api.put('/settings/theme', {
        sidebar_color: cleanSidebar,
        sidebar_accent_color: cleanAccent,
        header_color: cleanHeader
      });
      if (res.data?.company) {
        updateCompany(res.data.company);
        setSidebarColor(res.data.company.sidebar_color || cleanSidebar);
        setAccentColor(res.data.company.sidebar_accent_color || cleanAccent);
        setHeaderColor(res.data.company.header_color || cleanHeader);
      }
      setSavedMsg('Theme applied! Sidebar & Header updated.');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save theme settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    saveThemeColors(sidebarColor, accentColor, headerColor);
  };

  const handleAddPreset = async () => {
    setError('');
    if (!newPresetName.trim()) {
      setError('Enter a name to save this custom theme preset.');
      return;
    }
    const cleanSidebar = normalizeHexInput(sidebarColor);
    const cleanAccent = normalizeHexInput(accentColor);
    const cleanHeader = normalizeHexInput(headerColor);
    if (!cleanSidebar || !cleanAccent || !cleanHeader) {
      setError('Enter valid color codes before saving as a preset.');
      return;
    }

    setSavingPreset(true);
    try {
      await api.post('/settings/themes', {
        name: newPresetName.trim(),
        sidebar_color: cleanSidebar,
        sidebar_accent_color: cleanAccent,
        header_color: cleanHeader
      });
      setNewPresetName('');
      const res = await api.get('/settings/themes');
      setPresets(res.data?.presets || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save theme preset');
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeletePreset = async (preset, e) => {
    e.stopPropagation();
    if (!confirm(`Delete theme preset "${preset.name}"?`)) return;
    try {
      await api.delete(`/settings/themes/${preset.id}`);
      setPresets((prev) => prev.filter((p) => p.id !== preset.id));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete preset');
    }
  };

  const handleReset = () => {
    saveThemeColors('#0F172A', '#2563EB', '#FFFFFF');
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Palette className="w-5 h-5 text-blue-600" /> Theme Settings (Dynamic Colors)
        </h1>
        <p className="text-xs text-slate-500">
          Pick any color dynamically, enter hex codes (e.g. <code>#0F172A</code>) or color names (e.g. <code>navy</code>, <code>darkgreen</code>), and save custom theme presets.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-5">
          {/* Dynamic Color Pickers & Codes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Sidebar Color *</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={validSidebar}
                  onChange={(e) => setSidebarColor(e.target.value.toUpperCase())}
                  className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white shrink-0"
                />
                <input
                  type="text"
                  required
                  value={sidebarColor}
                  onChange={(e) => setSidebarColor(e.target.value)}
                  placeholder="#0F172A or navy"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Active Menu Color *</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={validAccent}
                  onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                  className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white shrink-0"
                />
                <input
                  type="text"
                  required
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  placeholder="#2563EB or teal"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Top Bar Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={validHeader}
                  onChange={(e) => setHeaderColor(e.target.value.toUpperCase())}
                  className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white shrink-0"
                />
                <input
                  type="text"
                  required
                  value={headerColor}
                  onChange={(e) => setHeaderColor(e.target.value)}
                  placeholder="#FFFFFF"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          {/* Save Current Colors as New Dynamic Preset */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="New preset name (e.g. Company Blue, Gold Dark)..."
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="button"
              disabled={savingPreset}
              onClick={handleAddPreset}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" /> {savingPreset ? 'Adding...' : 'Save as Dynamic Theme'}
            </button>
          </div>

          {/* Saved Dynamic Theme Presets */}
          <div>
            <div className="text-xs font-bold text-slate-800 mb-2">Saved Themes (Click to Apply)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {presets.map((preset) => {
                const isSelected =
                  validSidebar === preset.sidebar_color &&
                  validAccent === preset.sidebar_accent_color &&
                  validHeader === (preset.header_color || '#FFFFFF');
                return (
                  <div
                    key={preset.id}
                    onClick={() => {
                      setSidebarColor(preset.sidebar_color);
                      setAccentColor(preset.sidebar_accent_color);
                      setHeaderColor(preset.header_color || '#FFFFFF');
                      saveThemeColors(preset.sidebar_color, preset.sidebar_accent_color, preset.header_color || '#FFFFFF');
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        saveThemeColors(preset.sidebar_color, preset.sidebar_accent_color, preset.header_color || '#FFFFFF');
                      }
                    }}
                    className={`relative group flex items-center gap-2 p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      isSelected
                        ? 'border-blue-500 ring-2 ring-blue-100 bg-blue-50/40'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-lg border border-slate-300 shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: preset.sidebar_color }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: preset.sidebar_accent_color }}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-semibold text-slate-800 truncate">{preset.name}</span>
                      <span className="block text-[10px] font-mono text-slate-500">{preset.sidebar_color}</span>
                    </span>
                    {!preset.is_system && (
                      <button
                        type="button"
                        onClick={(e) => handleDeletePreset(preset, e)}
                        title="Delete custom theme"
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Default
            </button>

            <div className="flex items-center gap-3">
              {savedMsg && <span className="text-xs font-semibold text-emerald-600">{savedMsg}</span>}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save & Apply Theme'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Sidebar + Top Header Preview */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Live Layout Preview</div>
          <div className="rounded-xl overflow-hidden border border-slate-200 shadow-sm flex min-h-[240px]">
            <div
              className="w-3/5 p-3 space-y-2.5 transition-colors"
              style={{
                backgroundColor: validSidebar,
                color: previewIsLight ? '#0F172A' : '#E2E8F0',
                borderRight: previewIsLight ? '1px solid #E2E8F0' : 'none'
              }}
            >
              <div className="flex items-center gap-2 pb-2" style={{ borderBottom: `1px solid ${previewIsLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.1)'}` }}>
                {company?.logo_data ? (
                  <img src={company.logo_data} alt="Logo" className="w-6 h-6 rounded object-contain bg-white p-0.5 shrink-0" />
                ) : (
                  <div
                    className="w-6 h-6 rounded flex items-center justify-center font-bold text-[10px] shrink-0"
                    style={{ backgroundColor: validAccent, color: accentIsLight ? '#0F172A' : '#FFFFFF' }}
                  >
                    {company?.short_name || 'SK'}
                  </div>
                )}
                <div className={`text-[11px] font-bold truncate ${previewIsLight ? 'text-slate-900' : 'text-white'}`}>
                  {company?.company_name || 'SK Geo Drill'}
                </div>
              </div>

              <div className="space-y-1">
                <div
                  className="px-2 py-1 rounded text-[11px] font-semibold"
                  style={{ backgroundColor: validAccent, color: accentIsLight ? '#0F172A' : '#FFFFFF' }}
                >
                  Overview (Active)
                </div>
                <div className={`px-2 py-1 rounded text-[11px] ${previewIsLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  Live Stock
                </div>
                <div className={`px-2 py-1 rounded text-[11px] ${previewIsLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  Theme Settings
                </div>
              </div>
            </div>

            <div className="w-2/5 bg-slate-50 flex flex-col">
              <div
                className="px-2.5 py-2 border-b text-[10px] font-semibold truncate"
                style={{
                  backgroundColor: validHeader,
                  borderColor: headerIsLight ? '#E2E8F0' : 'rgba(255,255,255,0.12)',
                  color: headerIsLight ? '#0F172A' : '#FFFFFF'
                }}
              >
                Top Header
              </div>
              <div className="p-2.5 space-y-1.5">
                <div className="h-2 w-12 rounded bg-slate-200" />
                <div className="h-6 rounded bg-white border border-slate-200" />
                <div className="h-6 rounded bg-white border border-slate-200" />
              </div>
            </div>
          </div>
          <div className="text-[10px] font-mono text-slate-500">
            Sidebar: {validSidebar} • Accent: {validAccent} • Top: {validHeader}
          </div>
        </div>
      </form>
    </div>
  );
}

const SAMPLE_PREVIEW_VALUES = {
  transfer_number: 'TRF-2026-0008',
  transfer_type: 'india_to_mining',
  from_location: 'India Main Hub',
  to_location: 'Coast mine',
  transport_mode: 'SEA',
  dispatch_date: '2026-12-04',
  expected_eta: '2026-12-18',
  tracking_number: 'AWB-998811',
  target_vehicle: 'Core 200 Hydraulic Core Drilling Rig (C200-001)',
  chassis_numbers: 'C200-097',
  items_summary: 'HQ Wireline Drill Rod (3m) (5 pcs)',
  status: 'IN TRANSIT',
  received_date: '2026-12-04 05:10 PM',
  received_by: 'Coast Mine Manager',
  created_by: 'Admin',
  request_number: 'REQ-2026-0003',
  requesting_location: 'Ghana Warehouse 1',
  priority: 'HIGH',
  needed_by: '2026-12-15',
  requested_by: 'Ghana WH Manager',
  reviewed_by: 'Admin',
  po_number: 'PO-2026-0004',
  supplier_name: 'Atlas Drilling Supplies',
  destination_name: 'India Main Hub',
  order_date: '2026-12-04',
  expected_date: '2026-12-20',
  total_amount: '4,50,000.00',
  currency: 'INR',
  location_name: 'Ghana Warehouse 1',
  product_name: 'HQ Wireline Drill Rod (3m)',
  qty_change: '+10 pcs',
  remarks: 'Opening stock count',
  updated_by: 'Ghana WH Manager',
  expense_number: 'EXP-2026-0005',
  category_name: 'Sea Freight',
  amount: '25,000.00',
  amount_inr: '25,000.00',
  vendor_or_payee: 'Global Cargo Logistics',
  expense_date: '2026-12-04',
  recorded_by: 'India Hub Manager'
};

function renderPreviewText(tplStr, companyName) {
  const vars = { ...SAMPLE_PREVIEW_VALUES, company_name: companyName || 'SK Geo Drill' };
  return String(tplStr || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) => vars[k] || '-');
}

export function NotificationTemplatesSettings() {
  const { company } = useAuth();
  const [templates, setTemplates] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    is_enabled: true,
    notify_admin: true,
    recipient_emails: '',
    subject: '',
    body: ''
  });
  const [tab, setTab] = useState('edit');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTpl, setNewTpl] = useState({
    name: '',
    description: '',
    recipient_emails: '',
    subject: '[{{company_name}}] Notification Alert',
    body: 'Hello Team,\n\nEnter your email notification message here.\n\nRegards,\n{{company_name}}'
  });
  const bodyRef = useRef(null);

  const selectTemplate = (tpl) => {
    if (!tpl) return;
    setSelectedId(tpl.id);
    setForm({
      name: tpl.name || '',
      description: tpl.description || '',
      is_enabled: Boolean(tpl.is_enabled),
      notify_admin: tpl.notify_admin !== 0,
      recipient_emails: tpl.recipient_emails || '',
      subject: tpl.subject || '',
      body: tpl.body || ''
    });
    setSavedMsg('');
    setError('');
    setTestResult(null);
  };

  const loadTemplates = async (preferId = null) => {
    try {
      const res = await api.get('/settings/notifications');
      const list = res.data?.templates || [];
      setTemplates(list);
      const target = (preferId && list.find((t) => t.id === preferId)) || list[0];
      if (target) selectTemplate(target);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load notification templates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const selectedTemplate = templates.find((t) => t.id === selectedId) || null;
  const varList = String(selectedTemplate?.available_vars || 'company_name')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

  const insertVariable = (varName) => {
    const token = `{{${varName}}}`;
    const el = bodyRef.current;
    if (!el) {
      setForm((f) => ({ ...f, body: `${f.body}${token}` }));
      return;
    }
    const start = el.selectionStart ?? form.body.length;
    const end = el.selectionEnd ?? form.body.length;
    const nextBody = form.body.slice(0, start) + token + form.body.slice(end);
    setForm((f) => ({ ...f, body: nextBody }));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedTemplate) return;
    setError('');
    setSavedMsg('');
    setSaving(true);
    try {
      const res = await api.put(`/settings/notifications/${selectedTemplate.id}`, form);
      const updated = res.data?.template;
      if (updated) {
        setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      }
      setSavedMsg('Notification template saved! Future emails will use this content.');
      setTimeout(() => setSavedMsg(''), 3500);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save template');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!selectedTemplate) return;
    setTestResult(null);
    setTesting(true);
    try {
      const res = await api.post(`/settings/notifications/${selectedTemplate.id}/test`, {
        test_to: testTo,
        subject: form.subject,
        body: form.body
      });
      setTestResult({ ok: true, message: res.data?.message || 'Test notification sent!' });
    } catch (err) {
      setTestResult({ ok: false, message: err.response?.data?.message || 'Failed to send test email' });
    } finally {
      setTesting(false);
    }
  };

  const handleCreateTemplate = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/settings/notifications', newTpl);
      setCreateOpen(false);
      setNewTpl({
        name: '',
        description: '',
        recipient_emails: '',
        subject: '[{{company_name}}] Notification Alert',
        body: 'Hello Team,\n\nEnter your email notification message here.\n\nRegards,\n{{company_name}}'
      });
      if (res.data?.template?.id) {
        await loadTemplates(res.data.template.id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create template');
    }
  };

  const handleDeleteTemplate = async (tpl, e) => {
    e.stopPropagation();
    if (!confirm(`Delete custom template "${tpl.name}"?`)) return;
    try {
      await api.delete(`/settings/notifications/${tpl.id}`);
      const remaining = templates.filter((t) => t.id !== tpl.id);
      setTemplates(remaining);
      if (selectedId === tpl.id && remaining[0]) {
        selectTemplate(remaining[0]);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete template');
    }
  };

  if (loading) {
    return <div className="p-8 text-xs text-slate-500">Loading notification templates...</div>;
  }

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BellRing className="w-5 h-5 text-blue-600" /> Email Notification Templates
          </h1>
          <p className="text-xs text-slate-500">
            Customize email recipients, subject, and message content for ERP alerts. Saved content is automatically used when SMTP is enabled.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
        >
          <Plus className="w-4 h-4" /> New Custom Template
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left: Template List */}
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Notification Events ({templates.length})
          </div>
          {templates.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <div
                key={tpl.id}
                onClick={() => selectTemplate(tpl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectTemplate(tpl);
                  }
                }}
                className={`p-3.5 cursor-pointer transition-colors ${
                  active ? 'bg-blue-50/70 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{tpl.name}</div>
                    <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{tpl.description}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        tpl.is_enabled
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {tpl.is_enabled ? 'Active' : 'Off'}
                    </span>
                    {!tpl.is_system && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteTemplate(tpl, e)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Delete custom template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Email Composer Format */}
        {selectedTemplate && (
          <form onSubmit={handleSave} className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
            {/* Composer Toolbar */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">{selectedTemplate.name}</div>
                <div className="text-[11px] font-mono text-slate-500">Event Key: {selectedTemplate.template_key}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setTab('edit')}
                    className={`px-3 py-1 rounded-md font-semibold ${tab === 'edit' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    Edit Format
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('preview')}
                    className={`px-3 py-1 rounded-md font-semibold ${tab === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    Preview Email
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_enabled}
                    onChange={(e) => setForm((f) => ({ ...f, is_enabled: e.target.checked }))}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Enabled</span>
                </label>
              </div>
            </div>

            {tab === 'edit' ? (
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Template Title</label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Extra Recipient Emails (Optional — comma-separated)
                    </label>
                    <input
                      type="text"
                      value={form.recipient_emails}
                      onChange={(e) => setForm((f) => ({ ...f, recipient_emails: e.target.value }))}
                      placeholder="ops@company.com, accounts@company.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs font-semibold text-blue-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.notify_admin}
                    onChange={(e) => setForm((f) => ({ ...f, notify_admin: e.target.checked }))}
                    className="rounded border-blue-400 text-blue-600"
                  />
                  <span>
                    Auto-send to Admin (`owner` email &amp; Company Email) automatically for this event
                  </span>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Subject *</label>
                  <input
                    type="text"
                    required
                    value={form.subject}
                    onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-medium"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Email Message Content / Body *</label>
                    <span className="text-[11px] text-slate-500">Click any variable below to insert into message:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    {varList.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVariable(v)}
                        className="px-2 py-0.5 rounded-md bg-white border border-slate-300 hover:border-blue-400 hover:bg-blue-50 text-[11px] font-mono text-slate-700"
                      >
                        {`{{${v}}}`}
                      </button>
                    ))}
                  </div>
                  <textarea
                    ref={bodyRef}
                    rows={10}
                    required
                    value={form.body}
                    onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-sans leading-relaxed"
                    placeholder="Write your email notification format here..."
                  />
                </div>
              </div>
            ) : (
              <div className="p-6 bg-white space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b-2" style={{ borderColor: company?.sidebar_accent_color || '#2563EB' }}>
                  <div>
                    <span className="text-sm font-bold text-slate-900">{company?.company_name || 'SK Geo Drill'}</span>
                    <span className="text-xs text-slate-500 ml-2">— {company?.tagline || 'Vehicle & Export ERP'}</span>
                  </div>
                </div>
                <div className="text-xs text-slate-500 space-y-1 pb-2 border-b border-slate-100">
                  <div>
                    <span className="font-semibold text-slate-700">To: </span>
                    {[form.notify_admin ? 'Admin & Company Email' : null, form.recipient_emails || null].filter(Boolean).join(', ') || 'No recipients set'}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Subject: </span>
                    <span className="font-bold text-slate-900">{renderPreviewText(form.subject, company?.company_name)}</span>
                  </div>
                </div>
                <div className="text-[13px] text-slate-800 space-y-1 leading-relaxed">
                  {renderPreviewText(form.body, company?.company_name)
                    .split('\n')
                    .map((line, i) => {
                      if (!line.trim()) return <div key={i} className="h-2" />;
                      const colonIdx = line.indexOf(':');
                      if (colonIdx > 0 && colonIdx < 32 && !/^https?:/i.test(line.trim())) {
                        const label = line.slice(0, colonIdx).trim();
                        const val = line.slice(colonIdx + 1).trim();
                        if (val) {
                          return (
                            <div key={i}>
                              <strong className="text-slate-900">{label}:</strong> {val}
                            </div>
                          );
                        }
                      }
                      return <div key={i}>{line}</div>;
                    })}
                </div>
              </div>
            )}

            {/* Test Notification + Save Footer */}
            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder="Enter email to send a live test of this template..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  disabled={testing || !testTo.trim()}
                  onClick={handleSendTest}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> {testing ? 'Sending...' : 'Send Test Email'}
                </button>
              </div>
              {testResult && (
                <div
                  className={`p-2 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
                    testResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {testResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  <span>{testResult.message}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                {savedMsg && <span className="text-xs font-semibold text-emerald-600">{savedMsg}</span>}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Custom Notification Template">
        <form onSubmit={handleCreateTemplate} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Template Name *</label>
            <input
              type="text"
              required
              value={newTpl.name}
              onChange={(e) => setNewTpl((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Monthly Stock Summary"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={newTpl.description}
              onChange={(e) => setNewTpl((f) => ({ ...f, description: e.target.value }))}
              placeholder="When should this notification be used?"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient Emails</label>
            <input
              type="text"
              value={newTpl.recipient_emails}
              onChange={(e) => setNewTpl((f) => ({ ...f, recipient_emails: e.target.value }))}
              placeholder="owner@company.com, ops@company.com"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
            <input
              type="text"
              required
              value={newTpl.subject}
              onChange={(e) => setNewTpl((f) => ({ ...f, subject: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message Content *</label>
            <textarea
              rows={5}
              required
              value={newTpl.body}
              onChange={(e) => setNewTpl((f) => ({ ...f, body: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              Create Template
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const EMPTY_CUSTOM_FIELD_FORM = {
  label: '',
  field_type: 'text',
  options_text: '',
  is_required: false,
  show_in_table: true,
  show_in_export: true,
  sort_order: 0,
  is_active: true
};

export function CustomFieldsSettings() {
  const [selectedModule, setSelectedModule] = useState(CUSTOM_FIELD_MODULE_OPTIONS[0].key);
  const [allFields, setAllFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openModal, setOpenModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_CUSTOM_FIELD_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const res = await api.get('/settings/custom-fields');
      setAllFields(res.data?.fields || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load custom fields');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const currentModInfo = CUSTOM_FIELD_MODULE_OPTIONS.find((m) => m.key === selectedModule) || CUSTOM_FIELD_MODULE_OPTIONS[0];
  const moduleFields = allFields.filter((f) => f.module_key === selectedModule);
  const cfBulk = useBulkSelect(moduleFields);

  const openNewModal = () => {
    setEditing(null);
    setForm({ ...EMPTY_CUSTOM_FIELD_FORM, sort_order: moduleFields.length + 1 });
    setError('');
    setOpenModal(true);
  };

  const openEditModal = (fld) => {
    setEditing(fld);
    setForm({
      label: fld.label || '',
      field_type: fld.field_type || 'text',
      options_text: fld.options_text || '',
      is_required: Boolean(fld.is_required),
      show_in_table: Boolean(fld.show_in_table),
      show_in_export: Boolean(fld.show_in_export),
      sort_order: Number(fld.sort_order || 0),
      is_active: Boolean(fld.is_active)
    });
    setError('');
    setOpenModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/settings/custom-fields/${editing.id}`, form);
      } else {
        await api.post('/settings/custom-fields', {
          module_key: selectedModule,
          ...form
        });
      }
      setOpenModal(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save custom field');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (fld) => {
    try {
      await api.put(`/settings/custom-fields/${fld.id}`, {
        ...fld,
        is_active: !fld.is_active
      });
      await load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update status');
    }
  };

  const handleDelete = async (fld) => {
    if (!confirm(`Delete custom field "${fld.label}" from ${currentModInfo.label}?`)) return;
    try {
      await api.delete(`/settings/custom-fields/${fld.id}`);
      await load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete custom field');
    }
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ListPlus className="w-5 h-5 text-blue-600" /> Custom Fields Settings
          </h1>
          <p className="text-xs text-slate-500">
            Add custom fields to any ERP module. New fields automatically appear in forms, tables, and CSV / PDF exports.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" /> Add Custom Field
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
        {/* Left: Module Selector */}
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
            ERP Modules ({CUSTOM_FIELD_MODULE_OPTIONS.length})
          </div>
          {CUSTOM_FIELD_MODULE_OPTIONS.map((m) => {
            const count = allFields.filter((f) => f.module_key === m.key).length;
            const active = selectedModule === m.key;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedModule(m.key)}
                className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition-colors ${
                  active ? 'bg-blue-50/70 border-l-4 border-l-blue-600 text-blue-900' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="text-xs font-semibold truncate">{m.label}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${count > 0 ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Fields List */}
        <div className="lg:col-span-3 space-y-4">
          {/* Existing Built-in Fields Reference */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-800">
                  Existing / Built-in Fields — {currentModInfo.label} ({(currentModInfo.builtInFields || []).length})
                </div>
                <div className="text-[11px] text-slate-500">
                  Standard ERP fields already active in {currentModInfo.label}. New custom fields are added alongside these without changing existing fields.
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold uppercase">System Default</span>
            </div>
            <div className="p-4 flex flex-wrap gap-2">
              {(currentModInfo.builtInFields || []).map((bf) => (
                <div key={bf.key} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                  <span className="font-semibold text-slate-800">
                    {bf.label}{bf.required ? <span className="text-rose-600 ml-0.5">*</span> : ''}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="uppercase text-[10px] font-medium text-slate-500">{bf.type}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900">Custom Fields — {currentModInfo.label}</div>
                <div className="text-xs text-slate-500">{currentModInfo.description}</div>
              </div>
              <button
                type="button"
                onClick={openNewModal}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
              >
                <Plus className="w-3.5 h-3.5" /> Add to {currentModInfo.label}
              </button>
            </div>

          {cfBulk.selectedCount > 0 && (
            <div className="p-3 bg-white border-b border-slate-100">
              <BulkActionBar
                selectedCount={cfBulk.selectedCount}
                totalSelectable={cfBulk.selectableIds.length}
                allSelected={cfBulk.allSelected}
                onToggleAll={cfBulk.toggleAll}
                onClear={cfBulk.clearSelection}
                deleting={cfBulk.deleting}
                itemLabel="custom field"
                onDelete={() =>
                  cfBulk.runBulkDelete({
                    itemLabel: 'custom field',
                    deleteOne: (id) => api.delete(`/settings/custom-fields/${id}`),
                    onAfter: load
                  })
                }
              />
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading custom fields...</div>
          ) : moduleFields.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-xs font-semibold text-slate-700">No custom fields configured for {currentModInfo.label} yet.</div>
              <p className="text-[11px] text-slate-500">Click &quot;+ Add Custom Field&quot; to add extra fields like Date, Number, Dropdown, or Text.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-3 text-center w-10">
                      <input
                        type="checkbox"
                        checked={cfBulk.allSelected}
                        onChange={cfBulk.toggleAll}
                        aria-label="Select all custom fields"
                        className="rounded border-slate-300 text-blue-600"
                      />
                    </th>
                    <th className="px-4 py-3 text-center">Order</th>
                    <th className="px-4 py-3">Field Label</th>
                    <th className="px-4 py-3">Key</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Options / Rules</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {moduleFields.map((fld) => (
                    <tr key={fld.id} className={cfBulk.isSelected(fld.id) ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={cfBulk.isSelected(fld.id)}
                          onChange={() => cfBulk.toggleOne(fld.id)}
                          aria-label={`Select ${fld.label}`}
                          className="rounded border-slate-300 text-blue-600"
                        />
                      </td>
                      <td className="px-4 py-3 text-center text-slate-500 font-semibold">{fld.sort_order}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {fld.label}
                        {Boolean(fld.is_required) && <span className="ml-1 text-rose-600">*</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-blue-700">{fld.field_key}</td>
                      <td className="px-4 py-3 capitalize">{fld.field_type}</td>
                      <td className="px-4 py-3 text-[11px] text-slate-600 space-y-0.5">
                        {fld.options_text && <div className="truncate max-w-[180px]">Opts: {fld.options_text}</div>}
                        <div className="flex flex-wrap gap-1">
                          {Boolean(fld.is_required) && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">Required</span>}
                          {Boolean(fld.show_in_table) && <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">In Table</span>}
                          {Boolean(fld.show_in_export) && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">In Export</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${fld.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {fld.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(fld)}
                            title="Edit Field"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100"
                          >
                            <Edit2 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleActive(fld)}
                            className="px-2 py-1 border border-slate-300 rounded-md text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            {fld.is_active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(fld)}
                            title="Delete Field"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold hover:bg-rose-100"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      </div>

      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title={editing ? `Edit Custom Field — ${editing.label}` : `Add Custom Field to ${currentModInfo.label}`}
      >
        <form onSubmit={handleSave} className="space-y-3">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Field Label *</label>
              <input
                required
                type="text"
                value={form.label}
                onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                placeholder="e.g. Driver Phone, Insurance Expiry"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Field Type *</label>
              <select
                value={form.field_type}
                onChange={(e) => setForm((f) => ({ ...f, field_type: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CUSTOM_FIELD_TYPE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>

            {form.field_type === 'select' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dropdown Options * (comma-separated)
                </label>
                <input
                  required
                  type="text"
                  value={form.options_text}
                  onChange={(e) => setForm((f) => ({ ...f, options_text: e.target.value }))}
                  placeholder="e.g. Option A, Option B, Option C"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display Order</label>
              <input
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value || 0) }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_required}
                onChange={(e) => setForm((f) => ({ ...f, is_required: e.target.checked }))}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Required *</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.show_in_table}
                onChange={(e) => setForm((f) => ({ ...f, show_in_table: e.target.checked }))}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Show in Table</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.show_in_export}
                onChange={(e) => setForm((f) => ({ ...f, show_in_export: e.target.checked }))}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Show in Export</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Active</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div>
              {editing && (
                <button
                  type="button"
                  onClick={async () => {
                    await handleDelete(editing);
                    setOpenModal(false);
                    setEditing(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-rose-200 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Field
                </button>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpenModal(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Saving...' : (editing ? 'Update Field' : 'Add Custom Field')}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
