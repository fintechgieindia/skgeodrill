/**
 * All ERP sidebar modules mapped to permission keys for role-based access control.
 */
export const MODULE_GROUPS = [
  {
    group: 'Dashboard',
    modules: [
      { key: 'mod:dashboard', label: 'Overview', to: '/' },
      { key: 'mod:reorder_alerts', label: 'What to Buy (Alerts)', to: '/reorder-alerts' }
    ]
  },
  {
    group: 'Inventory & Products',
    modules: [
      { key: 'mod:inventory', label: 'Live Stock', to: '/inventory' },
      { key: 'mod:products', label: 'Product Catalog', to: '/products' },
      { key: 'mod:stock_ledger', label: 'Stock Movement Ledger', to: '/inventory/ledger' }
    ]
  },
  {
    group: 'Procurement (Suppliers)',
    modules: [
      { key: 'mod:purchase_orders', label: 'Purchase Orders', to: '/purchase-orders' },
      { key: 'mod:suppliers', label: 'Suppliers', to: '/suppliers' }
    ]
  },
  {
    group: 'Exports & Transfers',
    modules: [
      { key: 'mod:stock_requests', label: 'Stock Requests (Indents)', to: '/stock-requests' },
      { key: 'mod:transfers_exports', label: 'India → Warehouse Exports', to: '/transfers/exports' },
      { key: 'mod:transfers_mining', label: 'India → Mining Areas', to: '/transfers/mining' },
      { key: 'mod:transfers_wh', label: 'Warehouse ↔ Warehouse', to: '/transfers/inter-warehouse' },
      { key: 'mod:transfers_in_transit', label: 'In-Transit / Incoming', to: '/transfers/in-transit' }
    ]
  },
  {
    group: 'Expenses & Costing',
    modules: [
      { key: 'mod:expenses_purchase', label: 'Purchase Expenses', to: '/expenses/purchase' },
      { key: 'mod:expenses_export', label: 'Export / Warehouse Expenses', to: '/expenses/export' },
      { key: 'mod:landed_cost', label: 'Landed Cost Summary', to: '/expenses/landed-cost' }
    ]
  },
  {
    group: 'Reports',
    modules: [
      { key: 'mod:reports_stock', label: 'Product Report', to: '/reports/stock' },
      { key: 'mod:reports_transfers', label: 'Transfer Report', to: '/reports/transfers' },
      { key: 'mod:reports_procurement', label: 'Supplier PO Report', to: '/reports/procurement' },
      { key: 'mod:reports_expenses', label: 'Expense Report', to: '/reports/expenses' }
    ]
  },
  {
    group: 'Settings & Admin',
    modules: [
      { key: 'mod:settings_company', label: 'Company Settings', to: '/settings/company' },
      { key: 'mod:settings_theme', label: 'Theme Settings', to: '/settings/theme' },
      { key: 'mod:settings_locations', label: 'Warehouses & Mining Areas', to: '/settings/locations' },
      { key: 'mod:settings_users', label: 'Users, Roles & Permissions', to: '/settings/users' },
      { key: 'mod:settings_rules', label: 'Product & Transfer Rules', to: '/settings/rules' },
      { key: 'mod:settings_custom_fields', label: 'Custom Fields', to: '/settings/custom-fields' },
      { key: 'mod:settings_smtp', label: 'SMTP / Email Settings', to: '/settings/smtp' },
      { key: 'mod:settings_notifications', label: 'Notification Templates', to: '/settings/notifications' },
      { key: 'mod:settings_expense_categories', label: 'Expense Categories', to: '/settings/expense-categories' },
      { key: 'mod:settings_audit_logs', label: 'Audit Activity Logs', to: '/settings/audit-logs' }
    ]
  }
];

export const ALL_MODULE_KEYS = MODULE_GROUPS.flatMap((g) => g.modules.map((m) => m.key));

export const WAREHOUSE_DEFAULT_MODULES = [
  'mod:dashboard',
  'mod:reorder_alerts',
  'mod:inventory',
  'mod:stock_ledger',
  'mod:stock_requests',
  'mod:transfers_wh',
  'mod:transfers_in_transit',
  'mod:expenses_export',
  'mod:reports_stock',
  'mod:reports_transfers',
  'mod:reports_expenses'
];

export const INDIA_MANAGER_DEFAULT_MODULES = [
  'scope:global',
  'mod:dashboard',
  'mod:reorder_alerts',
  'mod:inventory',
  'mod:products',
  'mod:stock_ledger',
  'mod:purchase_orders',
  'mod:suppliers',
  'mod:stock_requests',
  'mod:transfers_exports',
  'mod:transfers_mining',
  'mod:transfers_wh',
  'mod:transfers_in_transit',
  'mod:expenses_purchase',
  'mod:expenses_export',
  'mod:landed_cost',
  'mod:reports_stock',
  'mod:reports_transfers',
  'mod:reports_procurement',
  'mod:reports_expenses'
];

export function hasGlobalDataScope(user) {
  if (!user) return false;
  if (user.role_code === 'owner') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.includes('*') || perms.includes('scope:global')) return true;
  if (user.role_code === 'india_manager' && !perms.some((p) => p.startsWith('mod:'))) return true;
  return false;
}

export function getEffectiveModuleKeys(roleOrUser) {
  const perms = Array.isArray(roleOrUser?.permissions) ? roleOrUser.permissions : [];
  const roleCode = roleOrUser?.role_code || roleOrUser?.code;
  if (roleCode === 'owner' || perms.includes('*')) {
    return ['*', 'scope:global', ...ALL_MODULE_KEYS];
  }
  if (perms.some((p) => p.startsWith('mod:'))) {
    return perms;
  }
  if (roleCode === 'india_manager') {
    return INDIA_MANAGER_DEFAULT_MODULES;
  }
  return WAREHOUSE_DEFAULT_MODULES;
}

export function hasModuleAccess(user, modKey) {
  if (!user) return false;
  if (user.role_code === 'owner') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.includes('*')) return true;
  const effective = getEffectiveModuleKeys(user);
  return effective.includes(modKey);
}
