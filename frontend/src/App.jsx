import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MODULE_GROUPS } from './utils/permissions';
import MainLayout from './layouts/MainLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ReorderAlerts from './pages/ReorderAlerts';
import InventoryStock from './pages/InventoryStock';
import VehicleTracker from './pages/VehicleTracker';
import Products from './pages/Products';
import StockLedger from './pages/StockLedger';
import PurchaseOrders from './pages/PurchaseOrders';
import Suppliers from './pages/Suppliers';
import StockRequests from './pages/StockRequests';
import TransfersPage from './pages/TransfersPage';
import ExpensesPage from './pages/ExpensesPage';
import LandedCostPage from './pages/LandedCostPage';
import ReportsPage from './pages/ReportsPage';
import {
  CompanySettings,
  ThemeSettings,
  SmtpSettings,
  NotificationTemplatesSettings,
  CustomFieldsSettings,
  LocationsSettings,
  UsersRolesSettings,
  RulesSettings,
  ExpenseCategoriesSettings,
  AuditLogsSettings
} from './pages/SettingsPages';

const ALL_MODULES_FLAT = MODULE_GROUPS.flatMap((g) => g.modules);

function ProtectedRoute({ children, moduleKey }) {
  const auth = useAuth();
  if (!auth) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading...</div>;
  }
  const { user, loading, hasModule } = auth;
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (moduleKey && !hasModule(moduleKey)) {
    const firstAllowed = ALL_MODULES_FLAT.find((m) => hasModule(m.key));
    if (firstAllowed && firstAllowed.key !== moduleKey) {
      return <Navigate to={firstAllowed.to} replace />;
    }
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        No module permissions assigned to this role. Contact Admin.
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <MainLayout />
              </ProtectedRoute>
            }
          >
            {/* Dashboard */}
            <Route index element={<ProtectedRoute moduleKey="mod:dashboard"><Dashboard /></ProtectedRoute>} />
            <Route path="reorder-alerts" element={<ProtectedRoute moduleKey="mod:reorder_alerts"><ReorderAlerts /></ProtectedRoute>} />

            {/* Inventory & Products */}
            <Route path="inventory" element={<ProtectedRoute moduleKey="mod:inventory"><InventoryStock /></ProtectedRoute>} />
            <Route path="inventory/vehicles" element={<ProtectedRoute moduleKey="mod:inventory"><VehicleTracker /></ProtectedRoute>} />
            <Route path="inventory/ledger" element={<ProtectedRoute moduleKey="mod:stock_ledger"><StockLedger /></ProtectedRoute>} />
            <Route path="products" element={<ProtectedRoute moduleKey="mod:products"><Products /></ProtectedRoute>} />

            {/* Procurement */}
            <Route path="purchase-orders" element={<ProtectedRoute moduleKey="mod:purchase_orders"><PurchaseOrders /></ProtectedRoute>} />
            <Route path="suppliers" element={<ProtectedRoute moduleKey="mod:suppliers"><Suppliers /></ProtectedRoute>} />

            {/* Exports & Transfers */}
            <Route path="stock-requests" element={<ProtectedRoute moduleKey="mod:stock_requests"><StockRequests /></ProtectedRoute>} />
            <Route path="transfers/exports" element={<ProtectedRoute moduleKey="mod:transfers_exports"><TransfersPage mode="india_to_warehouse" /></ProtectedRoute>} />
            <Route path="transfers/mining" element={<ProtectedRoute moduleKey="mod:transfers_mining"><TransfersPage mode="india_to_mining" /></ProtectedRoute>} />
            <Route path="transfers/inter-warehouse" element={<ProtectedRoute moduleKey="mod:transfers_wh"><TransfersPage mode="warehouse_to_warehouse" /></ProtectedRoute>} />
            <Route path="transfers/in-transit" element={<ProtectedRoute moduleKey="mod:transfers_in_transit"><TransfersPage mode="in_transit" /></ProtectedRoute>} />

            {/* Expenses & Costing */}
            <Route path="expenses/purchase" element={<ProtectedRoute moduleKey="mod:expenses_purchase"><ExpensesPage scope="purchase" /></ProtectedRoute>} />
            <Route path="expenses/export" element={<ProtectedRoute moduleKey="mod:expenses_export"><ExpensesPage scope="export_transfer" /></ProtectedRoute>} />
            <Route path="expenses/landed-cost" element={<ProtectedRoute moduleKey="mod:landed_cost"><LandedCostPage /></ProtectedRoute>} />

            {/* Reports */}
            <Route path="reports/stock" element={<ProtectedRoute moduleKey="mod:reports_stock"><ReportsPage type="stock" /></ProtectedRoute>} />
            <Route path="reports/transfers" element={<ProtectedRoute moduleKey="mod:reports_transfers"><ReportsPage type="transfers" /></ProtectedRoute>} />
            <Route path="reports/procurement" element={<ProtectedRoute moduleKey="mod:reports_procurement"><ReportsPage type="procurement" /></ProtectedRoute>} />
            <Route path="reports/expenses" element={<ProtectedRoute moduleKey="mod:reports_expenses"><ReportsPage type="expenses" /></ProtectedRoute>} />

            {/* Settings & Admin */}
            <Route path="settings/company" element={<ProtectedRoute moduleKey="mod:settings_company"><CompanySettings /></ProtectedRoute>} />
            <Route path="settings/theme" element={<ProtectedRoute moduleKey="mod:settings_theme"><ThemeSettings /></ProtectedRoute>} />
            <Route path="settings/locations" element={<ProtectedRoute moduleKey="mod:settings_locations"><LocationsSettings /></ProtectedRoute>} />
            <Route path="settings/users" element={<ProtectedRoute moduleKey="mod:settings_users"><UsersRolesSettings /></ProtectedRoute>} />
            <Route path="settings/rules" element={<ProtectedRoute moduleKey="mod:settings_rules"><RulesSettings /></ProtectedRoute>} />
            <Route path="settings/custom-fields" element={<ProtectedRoute moduleKey="mod:settings_custom_fields"><CustomFieldsSettings /></ProtectedRoute>} />
            <Route path="settings/smtp" element={<ProtectedRoute moduleKey="mod:settings_smtp"><SmtpSettings /></ProtectedRoute>} />
            <Route path="settings/notifications" element={<ProtectedRoute moduleKey="mod:settings_notifications"><NotificationTemplatesSettings /></ProtectedRoute>} />
            <Route path="settings/expense-categories" element={<ProtectedRoute moduleKey="mod:settings_expense_categories"><ExpenseCategoriesSettings /></ProtectedRoute>} />
            <Route path="settings/audit-logs" element={<ProtectedRoute moduleKey="mod:settings_audit_logs"><AuditLogsSettings /></ProtectedRoute>} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
