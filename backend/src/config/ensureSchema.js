const pool = require('./db');

/**
 * Ensures extensible lookup tables & VARCHAR columns exist even on already-initialized DBs
 * without dropping existing user data.
 */
async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS location_types (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(60) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO location_types (code, name, is_system) VALUES
    ('warehouse', 'Export Warehouse', 1),
    ('mining_area', 'Mining Area', 1),
    ('india_hub', 'India Hub', 1)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_categories (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(60) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO product_categories (code, name, is_system) VALUES
    ('vehicle', 'Vehicle', 1),
    ('part', 'Vehicle Part', 1)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_units (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(30) NOT NULL UNIQUE,
      name VARCHAR(80) NOT NULL,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO product_units (code, name, is_system) VALUES
    ('unit', 'Unit', 1),
    ('pcs', 'Pieces (pcs)', 1),
    ('set', 'Set', 1),
    ('box', 'Box', 1),
    ('kg', 'Kilogram (kg)', 1),
    ('liter', 'Liter', 1)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS gst_rates (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(30) NOT NULL UNIQUE,
      name VARCHAR(60) NOT NULL,
      rate DECIMAL(5,2) NOT NULL UNIQUE,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO gst_rates (code, name, rate, is_system) VALUES
    ('0', '0%', 0.00, 1),
    ('5', '5%', 5.00, 1),
    ('12', '12%', 12.00, 1),
    ('18', '18%', 18.00, 1),
    ('28', '28%', 28.00, 1)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS expense_scopes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(60) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO expense_scopes (code, name, is_system) VALUES
    ('purchase', 'Purchase', 1),
    ('export', 'Export', 1),
    ('transfer', 'Transfer', 1),
    ('general', 'General', 1)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS transport_modes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(60) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    INSERT IGNORE INTO transport_modes (code, name, is_system) VALUES
    ('sea', 'Sea Freight', 1),
    ('air', 'Air Cargo', 1),
    ('road', 'Road Transport', 1),
    ('rail', 'Rail', 1)
  `);

  await pool.query(`ALTER TABLE locations MODIFY COLUMN type VARCHAR(60) NOT NULL`);
  await pool.query(`ALTER TABLE products MODIFY COLUMN category VARCHAR(60) NOT NULL`);
  await pool.query(`ALTER TABLE transfers MODIFY COLUMN status ENUM('draft', 'pending_approval', 'approved', 'in_transit', 'received', 'received_with_discrepancy', 'cancelled') NOT NULL DEFAULT 'in_transit'`);
  await pool.query(`ALTER TABLE transfers MODIFY COLUMN transport_mode VARCHAR(60) NOT NULL DEFAULT 'sea'`);
  await pool.query(`ALTER TABLE expense_categories MODIFY COLUMN expense_scope VARCHAR(60) NOT NULL DEFAULT 'export'`);
  await pool.query(`ALTER TABLE purchase_orders MODIFY COLUMN received_date DATETIME DEFAULT NULL`);
  await pool.query(`ALTER TABLE transfers MODIFY COLUMN received_date DATETIME DEFAULT NULL`);

  const safeAddColumn = async (table, col, def) => {
    const [cols] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, col]
    );
    if (!cols[0]?.cnt) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`);
    }
  };

  await safeAddColumn('purchase_orders', 'subtotal_amount', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER currency');
  await safeAddColumn('purchase_orders', 'gst_percent', 'DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER subtotal_amount');
  await safeAddColumn('purchase_orders', 'gst_amount', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER gst_percent');
  await safeAddColumn('po_items', 'gst_percent', 'DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER unit_cost');
  await safeAddColumn('po_items', 'gst_amount', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER gst_percent');
  await safeAddColumn('expenses', 'entry_scope', 'VARCHAR(30) DEFAULT NULL AFTER invoice_ref');
  await safeAddColumn('transfers', 'target_vehicle_unit_id', 'INT DEFAULT NULL AFTER request_id');
  await safeAddColumn('transfers', 'target_vehicle_product_id', 'INT DEFAULT NULL AFTER target_vehicle_unit_id');
  await pool.query(`UPDATE purchase_orders SET subtotal_amount = total_amount WHERE subtotal_amount = 0 AND total_amount > 0`);
  await pool.query(`UPDATE roles SET name = 'Admin' WHERE code = 'owner' AND name = 'Super Admin'`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_settings (
      id INT PRIMARY KEY DEFAULT 1,
      company_name VARCHAR(150) NOT NULL DEFAULT 'SK Geo Drill',
      short_name VARCHAR(10) DEFAULT 'SK',
      tagline VARCHAR(150) DEFAULT 'Vehicle & Export ERP',
      logo_data MEDIUMTEXT DEFAULT NULL,
      favicon_data MEDIUMTEXT DEFAULT NULL,
      email VARCHAR(150) DEFAULT NULL,
      phone VARCHAR(60) DEFAULT NULL,
      website VARCHAR(150) DEFAULT NULL,
      gst_number VARCHAR(60) DEFAULT NULL,
      address TEXT DEFAULT NULL,
      city VARCHAR(100) DEFAULT NULL,
      state VARCHAR(100) DEFAULT NULL,
      country VARCHAR(100) DEFAULT 'India',
      postal_code VARCHAR(30) DEFAULT NULL,
      sidebar_color VARCHAR(20) NOT NULL DEFAULT '#0F172A',
      sidebar_accent_color VARCHAR(20) NOT NULL DEFAULT '#2563EB',
      header_color VARCHAR(20) NOT NULL DEFAULT '#FFFFFF',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  await safeAddColumn('company_settings', 'favicon_data', 'MEDIUMTEXT DEFAULT NULL AFTER logo_data');
  await safeAddColumn('company_settings', 'sidebar_color', "VARCHAR(20) NOT NULL DEFAULT '#0F172A' AFTER postal_code");
  await safeAddColumn('company_settings', 'sidebar_accent_color', "VARCHAR(20) NOT NULL DEFAULT '#2563EB' AFTER sidebar_color");
  await safeAddColumn('company_settings', 'header_color', "VARCHAR(20) NOT NULL DEFAULT '#FFFFFF' AFTER sidebar_accent_color");
  await pool.query(`
    INSERT IGNORE INTO company_settings (id, company_name, short_name, tagline, country)
    VALUES (1, 'SK Geo Drill', 'SK', 'Vehicle & Export ERP', 'India')
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS theme_presets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(80) NOT NULL UNIQUE,
      sidebar_color VARCHAR(20) NOT NULL,
      sidebar_accent_color VARCHAR(20) NOT NULL,
      header_color VARCHAR(20) NOT NULL DEFAULT '#FFFFFF',
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    INSERT IGNORE INTO theme_presets (name, sidebar_color, sidebar_accent_color, header_color, is_system) VALUES
    ('Midnight Slate', '#0F172A', '#2563EB', '#FFFFFF', 1),
    ('Royal Navy', '#172554', '#3B82F6', '#FFFFFF', 1),
    ('Forest Emerald', '#064E3B', '#10B981', '#FFFFFF', 1),
    ('Deep Indigo', '#1E1B4B', '#6366F1', '#FFFFFF', 1),
    ('Charcoal Dark', '#18181B', '#F59E0B', '#FFFFFF', 1),
    ('Wine Maroon', '#4C0519', '#E11D48', '#FFFFFF', 1),
    ('Ocean Teal', '#134E4A', '#14B8A6', '#FFFFFF', 1),
    ('Clean White', '#FFFFFF', '#2563EB', '#FFFFFF', 1)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS smtp_settings (
      id INT PRIMARY KEY DEFAULT 1,
      is_enabled TINYINT(1) NOT NULL DEFAULT 0,
      host VARCHAR(150) DEFAULT NULL,
      port INT NOT NULL DEFAULT 587,
      encryption ENUM('none', 'tls', 'ssl') NOT NULL DEFAULT 'tls',
      username VARCHAR(150) DEFAULT NULL,
      password VARCHAR(255) DEFAULT NULL,
      from_name VARCHAR(150) DEFAULT NULL,
      from_email VARCHAR(150) DEFAULT NULL,
      reply_to VARCHAR(150) DEFAULT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    INSERT IGNORE INTO smtp_settings (id, is_enabled, port, encryption)
    VALUES (1, 0, 587, 'tls')
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS notification_templates (
      id INT AUTO_INCREMENT PRIMARY KEY,
      template_key VARCHAR(80) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      description VARCHAR(255) DEFAULT NULL,
      is_enabled TINYINT(1) NOT NULL DEFAULT 1,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      notify_admin TINYINT(1) NOT NULL DEFAULT 1,
      recipient_emails TEXT DEFAULT NULL,
      subject VARCHAR(255) NOT NULL,
      body TEXT NOT NULL,
      available_vars VARCHAR(500) DEFAULT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  await safeAddColumn('notification_templates', 'notify_admin', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER is_system');

  const defaultTemplates = [
    [
      'transfer_pending_approval',
      'Transfer Pending Admin Approval',
      'Sent when a warehouse submits a WH-to-WH transfer requiring Admin approval.',
      1,
      1,
      '[{{company_name}}] Approval Required: {{transfer_number}} ({{from_location}} → {{to_location}})',
      'Hello Admin,\n\nA Warehouse-to-Warehouse transfer requires your approval.\n\nTransfer #: {{transfer_number}}\nFrom: {{from_location}}\nTo: {{to_location}}\nItems: {{items_summary}}\nSubmitted By: {{created_by}}\n\nPlease review and approve in the ERP.\n\nRegards,\n{{company_name}}',
      'company_name,transfer_number,from_location,to_location,items_summary,created_by'
    ],
    [
      'transfer_dispatched',
      'Transfer / Export Dispatched',
      'Sent when stock or vehicles are dispatched (India → Warehouse, India → Mining, or WH ↔ WH).',
      1,
      1,
      '[{{company_name}}] Shipment Dispatched: {{transfer_number}} ({{from_location}} → {{to_location}})',
      'Hello Team,\n\nShipment {{transfer_number}} has been dispatched.\n\nFrom: {{from_location}}\nTo: {{to_location}}\nTransport Mode: {{transport_mode}}\nDispatch Date: {{dispatch_date}}\nExpected Arrival (ETA): {{expected_eta}}\nTracking / AWB: {{tracking_number}}\nTarget Vehicle: {{target_vehicle}}\nChassis Numbers: {{chassis_numbers}}\nItems: {{items_summary}}\n\nDispatched By: {{created_by}}\n\nRegards,\n{{company_name}}',
      'company_name,transfer_number,transfer_type,from_location,to_location,transport_mode,dispatch_date,expected_eta,tracking_number,target_vehicle,chassis_numbers,items_summary,created_by'
    ],
    [
      'transfer_received',
      'Shipment Received Confirmation',
      'Sent when destination warehouse or mining site confirms shipment receipt.',
      1,
      1,
      '[{{company_name}}] Shipment Received: {{transfer_number}} ({{status}})',
      'Hello Team,\n\nShipment {{transfer_number}} has been marked as {{status}}.\n\nFrom: {{from_location}}\nTo: {{to_location}}\nReceived Date: {{received_date}}\nConfirmed By: {{received_by}}\nItems: {{items_summary}}\n\nRegards,\n{{company_name}}',
      'company_name,transfer_number,from_location,to_location,status,received_date,received_by,items_summary'
    ],
    [
      'transfer_cancelled',
      'Shipment Cancelled & Stock Restored',
      'Sent when an in-transit or pending transfer is cancelled.',
      1,
      1,
      '[{{company_name}}] Shipment Cancelled: {{transfer_number}}',
      'Hello Team,\n\nShipment {{transfer_number}} ({{from_location}} → {{to_location}}) has been cancelled and stock has been restored.\n\nItems: {{items_summary}}\nCancelled By: {{created_by}}\n\nRegards,\n{{company_name}}',
      'company_name,transfer_number,from_location,to_location,items_summary,created_by'
    ],
    [
      'stock_request_created',
      'New Stock Request (Indent)',
      'Sent when a warehouse submits a new stock/vehicle request to India Hub.',
      1,
      1,
      '[{{company_name}}] New Stock Request {{request_number}} from {{requesting_location}}',
      'Hello India Hub Team,\n\nA new stock request has been submitted.\n\nRequest #: {{request_number}}\nRequesting Warehouse: {{requesting_location}}\nPriority: {{priority}}\nNeeded By: {{needed_by}}\nRequested By: {{requested_by}}\nItems: {{items_summary}}\n\nPlease review and approve in the ERP.\n\nRegards,\n{{company_name}}',
      'company_name,request_number,requesting_location,priority,needed_by,requested_by,items_summary'
    ],
    [
      'stock_request_reviewed',
      'Stock Request Approved / Rejected',
      'Sent when India Hub approves or rejects a warehouse stock request.',
      1,
      1,
      '[{{company_name}}] Stock Request {{request_number}} {{status}}',
      'Hello Team,\n\nStock Request {{request_number}} for {{requesting_location}} has been {{status}}.\n\nReviewed By: {{reviewed_by}}\n\nRegards,\n{{company_name}}',
      'company_name,request_number,requesting_location,status,reviewed_by'
    ],
    [
      'po_created',
      'Purchase Order Created',
      'Sent when a new supplier Purchase Order is created.',
      1,
      1,
      '[{{company_name}}] New Purchase Order: {{po_number}} ({{supplier_name}})',
      'Hello Team,\n\nA new Purchase Order has been created.\n\nPO Number: {{po_number}}\nSupplier: {{supplier_name}}\nDestination: {{destination_name}}\nOrder Date: {{order_date}}\nExpected Date (ETA): {{expected_date}}\nTotal Amount: {{currency}} {{total_amount}}\nCreated By: {{created_by}}\n\nRegards,\n{{company_name}}',
      'company_name,po_number,supplier_name,destination_name,order_date,expected_date,total_amount,currency,created_by'
    ],
    [
      'po_received',
      'Purchase Order Goods Received',
      'Sent when supplier PO goods are received at India Main Hub.',
      1,
      1,
      '[{{company_name}}] PO Received: {{po_number}} ({{status}})',
      'Hello Team,\n\nGoods have been received for Purchase Order {{po_number}}.\n\nSupplier: {{supplier_name}}\nDestination: {{destination_name}}\nStatus: {{status}}\nReceived Date: {{received_date}}\nReceived By: {{received_by}}\n\nRegards,\n{{company_name}}',
      'company_name,po_number,supplier_name,destination_name,status,received_date,received_by'
    ],
    [
      'stock_adjusted',
      'Stock Adjusted / Opening Stock Added',
      'Sent when stock is manually adjusted or opening stock is added at any warehouse or hub.',
      1,
      1,
      '[{{company_name}}] Stock Updated at {{location_name}}: {{product_name}} ({{qty_change}})',
      'Hello Admin,\n\nA manual stock update / opening stock entry was recorded.\n\nLocation: {{location_name}}\nProduct: {{product_name}}\nQty Change: {{qty_change}}\nRemarks: {{remarks}}\nUpdated By: {{updated_by}}\n\nRegards,\n{{company_name}}',
      'company_name,location_name,product_name,qty_change,remarks,updated_by'
    ],
    [
      'expense_recorded',
      'New Expense Recorded',
      'Sent when a Purchase, Export, or Warehouse expense is logged in the ERP.',
      1,
      1,
      '[{{company_name}}] Expense Recorded: {{expense_number}} ({{currency}} {{amount}})',
      'Hello Admin,\n\nA new expense entry has been recorded.\n\nExpense #: {{expense_number}}\nCategory: {{category_name}}\nLocation: {{location_name}}\nAmount: {{currency}} {{amount}} (INR {{amount_inr}})\nVendor / Payee: {{vendor_or_payee}}\nDate: {{expense_date}}\nRecorded By: {{recorded_by}}\n\nRegards,\n{{company_name}}',
      'company_name,expense_number,category_name,location_name,amount,currency,amount_inr,vendor_or_payee,expense_date,recorded_by'
    ]
  ];

  for (const tpl of defaultTemplates) {
    await pool.query(
      `INSERT IGNORE INTO notification_templates
       (template_key, name, description, is_enabled, is_system, subject, body, available_vars)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      tpl
    );
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS custom_field_definitions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      module_key VARCHAR(60) NOT NULL,
      field_key VARCHAR(80) NOT NULL,
      label VARCHAR(120) NOT NULL,
      field_type VARCHAR(30) NOT NULL DEFAULT 'text',
      options_text TEXT DEFAULT NULL,
      is_required TINYINT(1) NOT NULL DEFAULT 0,
      show_in_table TINYINT(1) NOT NULL DEFAULT 1,
      show_in_export TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_module_field (module_key, field_key)
    )
  `);

  for (const tbl of ['products', 'vehicle_units', 'suppliers', 'purchase_orders', 'transfers', 'stock_requests', 'expenses', 'locations', 'users', 'expense_categories', 'inventory_stock']) {
    await safeAddColumn(tbl, 'custom_fields', 'LONGTEXT DEFAULT NULL');
  }
}

module.exports = { ensureSchema };
