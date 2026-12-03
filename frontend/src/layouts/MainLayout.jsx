import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, AlertTriangle, Package, Boxes, ClipboardList,
  ShoppingCart, Building2, Ship, Pickaxe, ArrowLeftRight, Clock,
  Receipt, DollarSign, TrendingUp, BarChart3, Settings, MapPin,
  Users, Sliders, Tag, History, LogOut, Menu, X, ChevronDown, ChevronRight, ShieldCheck
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function MainLayout() {
  const { user, badges, logout, isWarehouseManager, hasModule } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
        { modKey: 'mod:dashboard', to: '/', label: isWarehouseManager ? 'My Warehouse Dashboard' : 'Overview & KPIs', icon: LayoutDashboard, exact: true },
        { modKey: 'mod:reorder_alerts', to: '/reorder-alerts', label: 'What to Buy (Alerts)', icon: AlertTriangle, badge: badges.lowStock, badgeColor: 'bg-rose-500' }
      ]
    },
    {
      key: 'inventory',
      label: 'Inventory & Products',
      items: [
        { modKey: 'mod:inventory', to: '/inventory', label: isWarehouseManager ? 'My Warehouse Stock' : 'Live Stock (All Sites)', icon: Boxes },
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
        { modKey: 'mod:reports_stock', to: '/reports/stock', label: 'Stock & Movement Report', icon: BarChart3 },
        { modKey: 'mod:reports_procurement', to: '/reports/procurement', label: 'Supplier PO Report', icon: BarChart3 },
        { modKey: 'mod:reports_expenses', to: '/reports/expenses', label: 'Expense Report', icon: BarChart3 }
      ]
    },
    {
      key: 'settings',
      label: 'Settings & Admin',
      items: [
        { modKey: 'mod:settings_locations', to: '/settings/locations', label: 'Warehouses & Mining Areas', icon: MapPin },
        { modKey: 'mod:settings_users', to: '/settings/users', label: 'Users, Roles & Permissions', icon: Users },
        { modKey: 'mod:settings_rules', to: '/settings/rules', label: 'Product & Transfer Rules', icon: Sliders },
        { modKey: 'mod:settings_expense_categories', to: '/settings/expense-categories', label: 'Expense Categories', icon: Tag },
        { modKey: 'mod:settings_audit_logs', to: '/settings/audit-logs', label: 'Audit Activity Logs', icon: ShieldCheck }
      ]
    }
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white shadow-md">
            SK
          </div>
          <div>
            <div className="font-bold text-white text-sm tracking-wide">SK Gro Drill</div>
            <div className="text-[11px] text-slate-400">Vehicle & Export ERP</div>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden text-slate-400 hover:text-white"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Role Scope Pill */}
      <div className="px-4 py-3 border-b border-slate-800/80 bg-slate-950/40">
        <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Active Scope</div>
        <div className="text-xs font-medium text-blue-300 mt-0.5 truncate">
          {user?.role_name}
        </div>
        <div className="text-[11px] text-slate-400 truncate">
          {isWarehouseManager
            ? `${user?.location_name || 'Assigned Warehouse'} (Warehouse Only)`
            : (user?.location_name ? `${user.location_name} (Global)` : 'Global Access (All Sites)')}
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll px-3 py-3 space-y-3">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => hasModule(i.modKey));
          if (!visibleItems.length) return null;
          const isOpen = openGroups[group.key];
          return (
            <div key={group.key}>
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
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
                        className={({ isActive }) =>
                          `flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`
                        }
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge > 0 && (
                          <span className={`ml-2 px-1.5 py-0.5 text-[10px] font-bold rounded-full text-white ${item.badgeColor || 'bg-blue-500'}`}>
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
      <div className="p-3 border-t border-slate-800 bg-slate-950/40">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 w-[272px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-8 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="text-xs text-slate-500 font-medium">
                {isWarehouseManager
                  ? `Warehouse Portal — ${user?.location_name}`
                  : 'India Hub & Global Export Operations'}
              </div>
              <div className="text-sm font-semibold text-slate-800 capitalize">
                {location.pathname === '/' ? 'Executive Dashboard' : location.pathname.replace(/^\//, '').replace(/\//g, ' › ').replace(/-/g, ' ')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <MapPin className="w-3.5 h-3.5 text-blue-600" />
              {user?.location_name || 'Global'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              <Settings className="w-3.5 h-3.5" />
              {user?.role_code?.replace('_', ' ')}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
