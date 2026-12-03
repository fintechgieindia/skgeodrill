import React, { useEffect, useState } from 'react';
import { MapPin, Users, Sliders, Tag, ShieldCheck, Plus, Save, Edit2, Trash2 } from 'lucide-react';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { QuickLocationModal, LocationTypeSelect, ManageLocationTypesModal, ExpenseScopeSelect, ManageExpenseScopesModal } from '../components/QuickAddModals';
import {
  MODULE_GROUPS,
  ALL_MODULE_KEYS,
  WAREHOUSE_DEFAULT_MODULES,
  getEffectiveModuleKeys,
  hasGlobalDataScope
} from '../utils/permissions';
import { formatDate } from '../utils/format';

const EMPTY_LOCATION = { code: '', name: '', type: 'warehouse', country: '', city: '', currency: 'USD', manager_name: '', phone: '' };

export function LocationsSettings() {
  const [locations, setLocations] = useState([]);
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
      phone: loc.phone || ''
    });
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/settings/locations/${editing.id}`, form);
      } else {
        await api.post('/settings/locations', form);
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

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Country / City</th>
                <th className="px-4 py-3">Currency</th>
                <th className="px-4 py-3">Manager</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {locations.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{l.code}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{l.name}</td>
                  <td className="px-4 py-3 capitalize">{l.type.replace('_', ' ')}</td>
                  <td className="px-4 py-3">{[l.city, l.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-4 py-3 font-medium">{l.currency}</td>
                  <td className="px-4 py-3">{l.manager_name || '—'}</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{l.phone || '—'}</td>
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
              <label className="block text-xs font-semibold mb-1">Manager Name</label>
              <input value={form.manager_name} onChange={(e) => setForm((f) => ({ ...f, manager_name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
          </div>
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
  const [form, setForm] = useState({ name: '', email: '', password: '', role_id: '3', location_id: '', phone: '' });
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
    setForm({ name: '', email: '', password: '', role_id: '3', location_id: '', phone: '' });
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
      phone: u.phone || ''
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
      setForm({ name: '', email: '', password: '', role_id: '3', location_id: '', phone: '' });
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
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3 w-12 text-center">S.No</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Assigned Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u, idx) => (
                <tr key={u.id} className="hover:bg-slate-50">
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
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit User — ${editing.email}` : 'Create User Account'}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name *</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email *</label>
              <input type="email" required disabled={!!editing} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 text-sm border rounded-lg disabled:bg-slate-100" />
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
  const [cats, setCats] = useState([]);
  const [scopesOpen, setScopesOpen] = useState(false);
  const [form, setForm] = useState({ code: '', name: '', expense_scope: 'export' });

  const load = () => api.get('/expenses/categories').then((r) => setCats(r.data.categories || []));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await api.post('/expenses/categories', form);
      setForm({ code: '', name: '', expense_scope: 'export' });
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add category');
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

      <form onSubmit={handleAdd} className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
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
      </form>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Scope</th>
              <th className="px-4 py-3 text-right">Delete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cats.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-mono font-bold text-blue-700">{c.code}</td>
                <td className="px-4 py-3 font-semibold">{c.name}</td>
                <td className="px-4 py-3 capitalize">{c.expense_scope}</td>
                <td className="px-4 py-3 text-right">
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ManageExpenseScopesModal
        open={scopesOpen}
        onClose={() => setScopesOpen(false)}
        onChanged={load}
      />
    </div>
  );
}

export function AuditLogsSettings() {
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    api.get('/settings/audit-logs').then((r) => setLogs(r.data.logs || []));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-600" /> Audit Activity Logs
        </h1>
        <p className="text-xs text-slate-500">Complete accountability trail across logins, stock changes, dispatches & expenses.</p>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-500">{formatDate(l.created_at)}</td>
                <td className="px-4 py-3 font-semibold">{l.user_name}</td>
                <td className="px-4 py-3 font-mono text-blue-700">{l.action}</td>
                <td className="px-4 py-3">{l.entity_type} #{l.entity_id || '—'}</td>
                <td className="px-4 py-3 text-slate-600">{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ManageExpenseScopesModal
        open={scopesOpen}
        onClose={() => setScopesOpen(false)}
        onChanged={load}
      />
    </div>
  );
}
