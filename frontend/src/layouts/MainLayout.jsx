import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, AlertTriangle, Package, Boxes, ClipboardList,
  ShoppingCart, Building2, Ship, Pickaxe, ArrowLeftRight, Clock,
  Receipt, DollarSign, TrendingUp, BarChart3, MapPin,
  Users, Sliders, Tag, History, LogOut, Menu, X, ChevronDown, ChevronRight, ShieldCheck, Truck,
  UserCircle2, Eye, EyeOff, KeyRound, Check, Mail, Palette, BellRing, ListPlus
} from 'lucide-react';
import api from '../api/client';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { isLightHexColor, normalizeHexInput } from '../utils/format';

export default function MainLayout() {
  const { user, updateUser, company, badges, logout, isOwner, isWarehouseManager, hasModule } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(() => {
    try {
      return localStorage.getItem('di_sidebar_open') !== 'false';
    } catch {
      return true;
    }
  });
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({
    name: '',
    phone: '',
    email: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [openGroups, setOpenGroups] = useState({
    dashboard: true,
    inventory: true,
    procurement: true,
    transfers: true,
    expenses: true,
    reports: true,
    settings: true
  });
  const location = useLocation();
  const navigate = useNavigate();

  const toggleGroup = (key) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const navGroups = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      items: [
        { modKey: 'mod:dashboard', to: '/', label: isWarehouseManager ? 'My Warehouse Dashboard' : 'Overview', icon: LayoutDashboard, exact: true },
        { modKey: 'mod:reorder_alerts', to: '/reorder-alerts', label: 'What to Buy (Alerts)', icon: AlertTriangle, badge: badges.lowStock, badgeColor: 'bg-rose-500' }
      ]
    },
    {
      key: 'inventory',
      label: 'Inventory & Products',
      items: [
        { modKey: 'mod:inventory', to: '/inventory', label: isWarehouseManager ? 'My Warehouse Stock' : 'Live Stock (All Sites)', icon: Boxes },
        { modKey: 'mod:inventory', to: '/inventory/vehicles', label: 'Vehicle Tracker (Chassis)', icon: Truck },
        { modKey: 'mod:products', to: '/products', label: 'Product Catalog', icon: Package },
        { modKey: 'mod:stock_ledger', to: '/inventory/ledger', label: 'Stock Movement Ledger', icon: History }
      ]
    },
    {
      key: 'procurement',
      label: 'Procurement (Suppliers)',
      items: [
        { modKey: 'mod:purchase_orders', to: '/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart, badge: badges.pendingPOs, badgeColor: 'bg-blue-500' },
        { modKey: 'mod:suppliers', to: '/suppliers', label: 'Suppliers', icon: Building2 }
      ]
    },
    {
      key: 'transfers',
      label: 'Exports & Transfers',
      items: [
        { modKey: 'mod:stock_requests', to: '/stock-requests', label: 'Stock Requests (Indents)', icon: ClipboardList, badge: badges.pendingRequests, badgeColor: 'bg-amber-500' },
        { modKey: 'mod:transfers_exports', to: '/transfers/exports', label: 'India → Warehouse Exports', icon: Ship },
        { modKey: 'mod:transfers_mining', to: '/transfers/mining', label: 'India → Mining Areas', icon: Pickaxe },
        { modKey: 'mod:transfers_wh', to: '/transfers/inter-warehouse', label: 'Warehouse ↔ Warehouse', icon: ArrowLeftRight },
        { modKey: 'mod:transfers_in_transit', to: '/transfers/in-transit', label: isWarehouseManager ? 'Incoming / In-Transit' : 'In-Transit Shipments', icon: Clock, badge: badges.inTransit, badgeColor: 'bg-indigo-500' }
      ]
    },
    {
      key: 'expenses',
      label: 'Expenses & Costing',
      items: [
        { modKey: 'mod:expenses_purchase', to: '/expenses/purchase', label: 'Purchase Expenses', icon: Receipt },
        { modKey: 'mod:expenses_export', to: '/expenses/export', label: isWarehouseManager ? 'My Warehouse Expenses' : 'Export & Transfer Expenses', icon: DollarSign },
        { modKey: 'mod:landed_cost', to: '/expenses/landed-cost', label: 'Landed Cost Summary', icon: TrendingUp }
      ]
    },
    {
      key: 'reports',
      label: 'Reports',
      items: [
        { modKey: 'mod:reports_stock', to: '/reports/stock', label: 'Product Report', icon: BarChart3 },
        { modKey: 'mod:reports_transfers', to: '/reports/transfers', label: 'Transfer Report', icon: BarChart3 },
        { modKey: 'mod:reports_procurement', to: '/reports/procurement', label: 'Supplier PO Report', icon: BarChart3 },
        { modKey: 'mod:reports_expenses', to: '/reports/expenses', label: 'Expense Report', icon: BarChart3 }
      ]
    },
    {
      key: 'settings',
      label: 'Settings & Admin',
      items: [
        { modKey: 'mod:settings_company', to: '/settings/company', label: 'Company Settings', icon: Building2 },
        { modKey: 'mod:settings_theme', to: '/settings/theme', label: 'Theme Settings', icon: Palette },
        { modKey: 'mod:settings_locations', to: '/settings/locations', label: 'Warehouses & Mining Areas', icon: MapPin },
        { modKey: 'mod:settings_users', to: '/settings/users', label: 'Users, Roles & Permissions', icon: Users },
        { modKey: 'mod:settings_rules', to: '/settings/rules', label: 'Product & Transfer Rules', icon: Sliders },
        { modKey: 'mod:settings_custom_fields', to: '/settings/custom-fields', label: 'Custom Fields', icon: ListPlus },
        { modKey: 'mod:settings_smtp', to: '/settings/smtp', label: 'SMTP / Email Settings', icon: Mail },
        { modKey: 'mod:settings_notifications', to: '/settings/notifications', label: 'Notification Templates', icon: BellRing },
        { modKey: 'mod:settings_expense_categories', to: '/settings/expense-categories', label: 'Expense Categories', icon: Tag },
        { modKey: 'mod:settings_audit_logs', to: '/settings/audit-logs', label: 'Audit Activity Logs', icon: ShieldCheck }
      ]
    }
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleToggleSidebar = () => {
    if (window.innerWidth < 1024) {
      setSidebarOpen((prev) => !prev);
      return;
    }
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('di_sidebar_open', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const openProfileModal = () => {
    setProfileForm({
      name: user?.name || '',
      phone: user?.phone || '',
      email: user?.email || '',
      newPassword: '',
      confirmPassword: ''
    });
    setProfileError('');
    setProfileSuccess('');
    setShowNewPwd(false);
    setProfileOpen(true);
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');

    if (isOwner && profileForm.newPassword) {
      if (profileForm.newPassword.length < 6) {
        setProfileError('New password must be at least 6 characters.');
        return;
      }
      if (profileForm.newPassword !== profileForm.confirmPassword) {
        setProfileError('New password and Confirm password do not match.');
        return;
      }
    }

    setProfileSaving(true);
    try {
      const payload = {
        name: profileForm.name,
        phone: profileForm.phone
      };
      if (isOwner) {
        payload.email = profileForm.email;
        if (profileForm.newPassword) {
          payload.newPassword = profileForm.newPassword;
        }
      }
      const res = await api.put('/auth/profile', payload);
      if (res.data?.user) {
        updateUser(res.data.user);
      }
      setProfileForm((f) => ({ ...f, newPassword: '', confirmPassword: '' }));
      setProfileSuccess('Profile updated successfully!');
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setProfileSaving(false);
    }
  };

  const userInitials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  const sidebarBg = normalizeHexInput(company?.sidebar_color) || '#0F172A';
  const sidebarAccent = normalizeHexInput(company?.sidebar_accent_color) || '#2563EB';
  const sidebarIsLight = isLightHexColor(sidebarBg);
  const accentIsLight = isLightHexColor(sidebarAccent);
  const borderTone = sidebarIsLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.08)';
  const panelOverlay = sidebarIsLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(2, 6, 23, 0.25)';

  const renderSidebarContent = () => (
    <div
      className="flex flex-col h-full select-none transition-colors duration-200"
      style={{
        backgroundColor: sidebarBg,
        color: sidebarIsLight ? '#0F172A' : '#E2E8F0',
        borderRight: sidebarIsLight ? '1px solid #E2E8F0' : 'none'
      }}
    >
      {/* Brand Header */}
      <div
        className="flex items-center justify-between px-4 py-3.5 gap-2"
        style={{ borderBottom: `1px solid ${borderTone}` }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {company?.logo_data ? (
            <img
              src={company.logo_data}
              alt={company.company_name || 'Company Logo'}
              className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shadow-md shrink-0"
            />
          ) : (
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center font-bold shadow-md shrink-0 text-xs"
              style={{
                backgroundColor: sidebarAccent,
                color: accentIsLight ? '#0F172A' : '#FFFFFF'
              }}
            >
              {company?.short_name || 'SK'}
            </div>
          )}
          <div className="min-w-0">
            <div className={`font-bold text-sm tracking-wide truncate ${sidebarIsLight ? 'text-slate-900' : 'text-white'}`}>
              {company?.company_name || 'SK Geo Drill'}
            </div>
            <div className={`text-[11px] truncate ${sidebarIsLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {company?.tagline || 'Vehicle & Export ERP'}
            </div>
          </div>
        </div>
        <button
          type="button"
          className={`lg:hidden ${sidebarIsLight ? 'text-slate-500 hover:text-slate-900' : 'text-slate-400 hover:text-white'}`}
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll px-2.5 py-2.5 space-y-2.5">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => hasModule(i.modKey));
          if (!visibleItems.length) return null;
          const isOpen = openGroups[group.key];
          return (
            <div key={group.key}>
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                className={`w-full flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${
                  sidebarIsLight ? 'text-slate-500 hover:text-slate-800' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{group.label}</span>
                {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
              {isOpen && (
                <div className="mt-1 space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.exact}
                        onClick={() => setSidebarOpen(false)}
                        style={({ isActive }) => (
                          isActive
                            ? { backgroundColor: sidebarAccent, color: accentIsLight ? '#0F172A' : '#FFFFFF' }
                            : undefined
                        )}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            isActive
                              ? 'shadow-sm'
                              : (sidebarIsLight
                                  ? 'text-slate-700 hover:bg-slate-900/10 hover:text-slate-900'
                                  : 'text-slate-300 hover:bg-white/10 hover:text-white')
                          }`
                        }
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge > 0 && (
                          <span className={`ml-1.5 px-1.5 py-0.5 text-[10px] font-bold rounded-full text-white ${item.badgeColor || 'bg-blue-500'}`}>
                            {item.badge}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom User & Logout */}
      <div
        className="p-3"
        style={{ borderTop: `1px solid ${borderTone}`, backgroundColor: panelOverlay }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className={`text-xs font-semibold truncate ${sidebarIsLight ? 'text-slate-900' : 'text-white'}`}>{user?.name}</div>
            <div className={`text-[11px] truncate ${sidebarIsLight ? 'text-slate-500' : 'text-slate-400'}`}>{user?.email}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className={`p-2 rounded-lg transition-colors ${
              sidebarIsLight
                ? 'text-slate-500 hover:text-rose-600 hover:bg-slate-900/10'
                : 'text-slate-400 hover:text-rose-400 hover:bg-white/10'
            }`}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar (toggled by top three-line menu button) */}
      {desktopSidebarOpen && (
        <aside className="hidden lg:block w-[232px] shrink-0 sticky top-0 h-screen">
          {renderSidebarContent()}
        </aside>
      )}

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-[244px] max-w-[85vw] h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {(() => {
          const headerBg = normalizeHexInput(company?.header_color) || '#FFFFFF';
          const headerIsLight = isLightHexColor(headerBg);
          return (
            <header
              className="sticky top-0 z-30 border-b px-4 lg:px-6 py-2.5 flex items-center justify-between gap-3 transition-colors duration-200"
              style={{
                backgroundColor: headerBg,
                borderColor: headerIsLight ? '#E2E8F0' : 'rgba(255,255,255,0.12)',
                color: headerIsLight ? '#0F172A' : '#FFFFFF'
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={handleToggleSidebar}
                  title="Toggle Sidebar"
                  aria-label="Toggle Sidebar"
                  className={`p-2 rounded-lg border transition-colors shrink-0 ${
                    headerIsLight
                      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200/80'
                      : 'text-slate-200 hover:text-white hover:bg-white/10 border-white/15'
                  }`}
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <div className={`text-xs font-medium truncate ${headerIsLight ? 'text-slate-500' : 'text-slate-300'}`}>
                    {isWarehouseManager
                      ? `Warehouse Portal — ${user?.location_name}`
                      : 'India Hub & Global Export Operations'}
                  </div>
                  <div className={`text-sm font-semibold capitalize truncate ${headerIsLight ? 'text-slate-800' : 'text-white'}`}>
                    {location.pathname === '/' ? 'Executive Dashboard' : location.pathname.replace(/^\//, '').replace(/\//g, ' › ').replace(/-/g, ' ')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    headerIsLight
                      ? 'bg-slate-100 text-slate-700 border-slate-200'
                      : 'bg-white/10 text-slate-100 border-white/15'
                  }`}
                >
                  <MapPin className={`w-3.5 h-3.5 ${headerIsLight ? 'text-blue-600' : 'text-blue-300'}`} />
                  {user?.location_name || 'Global'}
                </span>
                <button
                  type="button"
                  onClick={openProfileModal}
                  title="View & Update Profile"
                  className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full border transition-colors shadow-2xs ${
                    headerIsLight
                      ? 'border-slate-200 bg-white hover:bg-slate-50 hover:border-blue-300 text-slate-800'
                      : 'border-white/20 bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0"
                    style={{ backgroundColor: sidebarAccent, color: accentIsLight ? '#0F172A' : '#FFFFFF' }}
                  >
                    {userInitials}
                  </span>
                  <span className="text-left leading-tight hidden sm:block">
                    <span className={`block text-xs font-semibold max-w-[140px] truncate ${headerIsLight ? 'text-slate-800' : 'text-white'}`}>
                      {user?.name}
                    </span>
                    <span className={`block text-[10px] font-medium capitalize ${headerIsLight ? 'text-blue-600' : 'text-blue-300'}`}>
                      {user?.role_name || user?.role_code?.replace('_', ' ')}
                    </span>
                  </span>
                </button>
              </div>
            </header>
          );
        })()}

        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Top Profile View & Update Modal (Compact 2-column layout — no scrollbar) */}
      <Modal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="My Profile"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleProfileSave} className="space-y-3">
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0"
                style={{ backgroundColor: sidebarAccent, color: accentIsLight ? '#0F172A' : '#FFFFFF' }}
              >
                {userInitials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">{user?.name}</div>
                <div className="text-xs text-slate-500 truncate">{user?.email}</div>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-1.5 shrink-0">
              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-semibold">
                {user?.role_name}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-medium">
                {user?.location_name || 'Global Access'}
              </span>
            </div>
          </div>

          {profileError && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {profileError}
            </div>
          )}
          {profileSuccess && (
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
              <Check className="w-4 h-4" /> {profileSuccess}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
              <div className="relative">
                <UserCircle2 className="w-4 h-4 text-slate-400 absolute left-2.5 top-2" />
                <input
                  required
                  type="text"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={profileForm.phone}
                onChange={(e) => setProfileForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                placeholder="+91 98765 43210"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Username / Email {isOwner ? '*' : '(Read-only)'}
              </label>
              <input
                type="email"
                required={isOwner}
                disabled={!isOwner}
                value={profileForm.email}
                onChange={(e) => setProfileForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500"
              />
              {!isOwner && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Only Admin can change your login username/email or password.
                </p>
              )}
            </div>

            {isOwner && (
              <>
                <div className="sm:col-span-2 pt-2 border-t border-slate-100 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  Change Password (Admin Only — Optional)
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
                  <div className="relative">
                    <input
                      type={showNewPwd ? 'text' : 'password'}
                      minLength={6}
                      value={profileForm.newPassword}
                      onChange={(e) => setProfileForm((f) => ({ ...f, newPassword: e.target.value }))}
                      className="w-full px-3 pr-9 py-1.5 text-sm border border-slate-300 rounded-lg"
                      placeholder="Leave blank to keep current"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPwd((s) => !s)}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                    >
                      {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
                  <input
                    type={showNewPwd ? 'text' : 'password'}
                    minLength={6}
                    value={profileForm.confirmPassword}
                    onChange={(e) => setProfileForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    placeholder="Re-enter new password"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="px-4 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={profileSaving}
                className="px-4 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {profileSaving ? 'Saving...' : 'Update Profile'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
