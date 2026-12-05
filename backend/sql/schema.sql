-- DhanushInventory MySQL 8.0 Schema
-- Vehicle & Parts Export, Warehouse Distribution, Mining Dispatch & Expense Tracking

CREATE DATABASE IF NOT EXISTS dhanush_inventory CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dhanush_inventory;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS expense_categories;
DROP TABLE IF EXISTS stock_ledger;
DROP TABLE IF EXISTS transfer_items;
DROP TABLE IF EXISTS transfers;
DROP TABLE IF EXISTS stock_request_items;
DROP TABLE IF EXISTS stock_requests;
DROP TABLE IF EXISTS po_items;
DROP TABLE IF EXISTS purchase_orders;
DROP TABLE IF EXISTS vehicle_units;
DROP TABLE IF EXISTS inventory_stock;
DROP TABLE IF EXISTS product_units;
DROP TABLE IF EXISTS product_categories;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS suppliers;
DROP TABLE IF EXISTS custom_field_definitions;
DROP TABLE IF EXISTS notification_templates;
DROP TABLE IF EXISTS theme_presets;
DROP TABLE IF EXISTS smtp_settings;
DROP TABLE IF EXISTS company_settings;
DROP TABLE IF EXISTS system_settings;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS location_types;
DROP TABLE IF EXISTS locations;

SET FOREIGN_KEY_CHECKS = 1;

-- 0. Location Types (Dynamic)
CREATE TABLE location_types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 1. Locations (India Hub, Warehouses, Mining Areas & custom types)
CREATE TABLE locations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  type VARCHAR(60) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  city VARCHAR(80) DEFAULT NULL,
  address TEXT DEFAULT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  manager_name VARCHAR(100) DEFAULT NULL,
  phone VARCHAR(40) DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 2. Roles
CREATE TABLE roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  permissions JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Users
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id INT NOT NULL,
  location_id INT DEFAULT NULL,
  phone VARCHAR(40) DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
  CONSTRAINT fk_users_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL
);

-- 4. System Settings (Rules & Configurations)
CREATE TABLE system_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 4b. Company Settings (Branding, Logo & Address)
CREATE TABLE company_settings (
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
);

-- 4d. Dynamic Theme Presets
CREATE TABLE theme_presets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  sidebar_color VARCHAR(20) NOT NULL,
  sidebar_accent_color VARCHAR(20) NOT NULL,
  header_color VARCHAR(20) NOT NULL DEFAULT '#FFFFFF',
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4c. SMTP / Email Settings
CREATE TABLE smtp_settings (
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
);

-- 4e. Email Notification Templates
CREATE TABLE notification_templates (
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
);

-- 4f. Dynamic Custom Field Definitions
CREATE TABLE custom_field_definitions (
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
);

-- 5. Suppliers
CREATE TABLE suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(100) DEFAULT NULL,
  email VARCHAR(120) DEFAULT NULL,
  phone VARCHAR(40) DEFAULT NULL,
  country VARCHAR(80) DEFAULT 'India',
  city VARCHAR(80) DEFAULT NULL,
  address TEXT DEFAULT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  lead_time_days INT NOT NULL DEFAULT 14,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. Product Categories & Units (Dynamic) & Products
CREATE TABLE product_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE product_units (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE gst_rates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(60) NOT NULL,
  rate DECIMAL(5,2) NOT NULL UNIQUE,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sku VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(60) NOT NULL,
  vehicle_model VARCHAR(80) DEFAULT NULL, -- e.g. Core 200, Core 1200
  compatible_models VARCHAR(255) DEFAULT NULL, -- for parts
  unit VARCHAR(30) NOT NULL DEFAULT 'unit', -- unit, pcs, box, set, liter
  requires_serial TINYINT(1) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  default_min_stock INT NOT NULL DEFAULT 2,
  description TEXT DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 7. Location-wise Inventory Stock
CREATE TABLE inventory_stock (
  id INT AUTO_INCREMENT PRIMARY KEY,
  location_id INT NOT NULL,
  product_id INT NOT NULL,
  available_qty INT NOT NULL DEFAULT 0,
  in_transit_qty INT NOT NULL DEFAULT 0,
  reserved_qty INT NOT NULL DEFAULT 0,
  damaged_qty INT NOT NULL DEFAULT 0,
  min_stock_level INT DEFAULT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_loc_prod (location_id, product_id),
  CONSTRAINT fk_inv_loc FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_inv_prod FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 8. Serialized Vehicle Units (Chassis / Engine Tracking)
CREATE TABLE vehicle_units (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  chassis_no VARCHAR(80) NOT NULL UNIQUE,
  engine_no VARCHAR(80) DEFAULT NULL,
  serial_no VARCHAR(80) DEFAULT NULL,
  current_location_id INT NOT NULL,
  status ENUM('in_stock', 'in_transit', 'deployed_mining', 'maintenance', 'damaged') NOT NULL DEFAULT 'in_stock',
  po_id INT DEFAULT NULL,
  last_transfer_id INT DEFAULT NULL,
  notes VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_vu_prod FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_vu_loc FOREIGN KEY (current_location_id) REFERENCES locations(id)
);

-- 9. Purchase Orders (Supplier -> India Main Hub)
CREATE TABLE purchase_orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  po_number VARCHAR(40) NOT NULL UNIQUE,
  supplier_id INT NOT NULL,
  destination_location_id INT NOT NULL,
  status ENUM('draft', 'ordered', 'in_transit', 'partially_received', 'received', 'cancelled') NOT NULL DEFAULT 'ordered',
  order_date DATE NOT NULL,
  expected_date DATE DEFAULT NULL,
  received_date DATETIME DEFAULT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  subtotal_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  gst_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  notes TEXT DEFAULT NULL,
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_po_sup FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT fk_po_dest FOREIGN KEY (destination_location_id) REFERENCES locations(id),
  CONSTRAINT fk_po_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE po_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  po_id INT NOT NULL,
  product_id INT NOT NULL,
  ordered_qty INT NOT NULL,
  received_qty INT NOT NULL DEFAULT 0,
  unit_cost DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  gst_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  CONSTRAINT fk_poi_po FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_poi_prod FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 10. Stock Requests (Indents from Warehouses)
CREATE TABLE stock_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_number VARCHAR(40) NOT NULL UNIQUE,
  requesting_location_id INT NOT NULL,
  target_source_location_id INT NOT NULL,
  status ENUM('pending', 'approved', 'rejected', 'fulfilled') NOT NULL DEFAULT 'pending',
  priority ENUM('normal', 'urgent') NOT NULL DEFAULT 'normal',
  needed_by DATE DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  requested_by INT DEFAULT NULL,
  reviewed_by INT DEFAULT NULL,
  reviewed_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sr_req_loc FOREIGN KEY (requesting_location_id) REFERENCES locations(id),
  CONSTRAINT fk_sr_src_loc FOREIGN KEY (target_source_location_id) REFERENCES locations(id),
  CONSTRAINT fk_sr_req_user FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_sr_rev_user FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE stock_request_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  product_id INT NOT NULL,
  requested_qty INT NOT NULL,
  approved_qty INT DEFAULT NULL,
  CONSTRAINT fk_sri_req FOREIGN KEY (request_id) REFERENCES stock_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_sri_prod FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 11. Exports, Mining Dispatches & Warehouse-to-Warehouse Transfers
CREATE TABLE transfers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transfer_number VARCHAR(40) NOT NULL UNIQUE,
  transfer_type ENUM('india_to_warehouse', 'india_to_mining', 'warehouse_to_warehouse') NOT NULL,
  from_location_id INT NOT NULL,
  to_location_id INT NOT NULL,
  status ENUM('draft', 'pending_approval', 'approved', 'in_transit', 'received', 'received_with_discrepancy', 'cancelled') NOT NULL DEFAULT 'in_transit',
  dispatch_date DATE NOT NULL,
  expected_arrival_date DATE DEFAULT NULL,
  received_date DATETIME DEFAULT NULL,
  transport_mode VARCHAR(60) NOT NULL DEFAULT 'sea',
  tracking_number VARCHAR(100) DEFAULT NULL,
  container_or_awb VARCHAR(100) DEFAULT NULL,
  request_id INT DEFAULT NULL,
  target_vehicle_unit_id INT DEFAULT NULL,
  target_vehicle_product_id INT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  created_by INT DEFAULT NULL,
  received_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tr_from FOREIGN KEY (from_location_id) REFERENCES locations(id),
  CONSTRAINT fk_tr_to FOREIGN KEY (to_location_id) REFERENCES locations(id),
  CONSTRAINT fk_tr_req FOREIGN KEY (request_id) REFERENCES stock_requests(id) ON DELETE SET NULL,
  CONSTRAINT fk_tr_cby FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_tr_rby FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE transfer_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transfer_id INT NOT NULL,
  product_id INT NOT NULL,
  sent_qty INT NOT NULL,
  received_qty INT NOT NULL DEFAULT 0,
  damaged_qty INT NOT NULL DEFAULT 0,
  serial_numbers JSON DEFAULT NULL,
  CONSTRAINT fk_ti_tr FOREIGN KEY (transfer_id) REFERENCES transfers(id) ON DELETE CASCADE,
  CONSTRAINT fk_ti_prod FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 12. Stock Ledger (Full Movement History)
CREATE TABLE stock_ledger (
  id INT AUTO_INCREMENT PRIMARY KEY,
  location_id INT NOT NULL,
  product_id INT NOT NULL,
  movement_type ENUM('po_receipt', 'transfer_out', 'transfer_in', 'adjustment', 'damage') NOT NULL,
  qty_change INT NOT NULL,
  reference_type VARCHAR(40) DEFAULT NULL,
  reference_id INT DEFAULT NULL,
  reference_code VARCHAR(50) DEFAULT NULL,
  remarks VARCHAR(255) DEFAULT NULL,
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sl_loc FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_sl_prod FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 13. Expense Scopes, Categories & Expenses
CREATE TABLE expense_scopes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE expense_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  expense_scope VARCHAR(60) NOT NULL DEFAULT 'export',
  is_active TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  expense_number VARCHAR(40) NOT NULL UNIQUE,
  category_id INT NOT NULL,
  location_id INT NOT NULL,
  po_id INT DEFAULT NULL,
  transfer_id INT DEFAULT NULL,
  expense_date DATE NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  exchange_rate_to_inr DECIMAL(10,4) NOT NULL DEFAULT 1.0000,
  amount_inr DECIMAL(14,2) NOT NULL,
  vendor_or_payee VARCHAR(120) DEFAULT NULL,
  invoice_ref VARCHAR(80) DEFAULT NULL,
  entry_scope VARCHAR(30) DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_exp_cat FOREIGN KEY (category_id) REFERENCES expense_categories(id),
  CONSTRAINT fk_exp_loc FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_exp_po FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE SET NULL,
  CONSTRAINT fk_exp_tr FOREIGN KEY (transfer_id) REFERENCES transfers(id) ON DELETE SET NULL,
  CONSTRAINT fk_exp_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 14. Audit Logs
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT DEFAULT NULL,
  user_name VARCHAR(100) DEFAULT NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id INT DEFAULT NULL,
  details TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
