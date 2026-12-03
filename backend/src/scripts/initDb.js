const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

async function initDb() {
  const isClean = process.argv.includes('--clean');
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  console.log(`Connected to MySQL server. Running schema.sql (${isClean ? 'CLEAN MODE' : 'DEMO MODE'})...`);
  const schemaSql = fs.readFileSync(path.join(__dirname, '../../sql/schema.sql'), 'utf8');
  await connection.query(schemaSql);

  const dbName = process.env.DB_NAME || 'dhanush_inventory';
  await connection.query(`USE \`${dbName}\``);

  // 0. Seed Default Location Types & Product Categories
  await connection.query(`
    INSERT IGNORE INTO location_types (code, name, is_system) VALUES
    ('warehouse', 'Export Warehouse', 1),
    ('mining_area', 'Mining Area', 1),
    ('india_hub', 'India Hub', 1)
  `);

  await connection.query(`
    INSERT IGNORE INTO product_categories (code, name, is_system) VALUES
    ('vehicle', 'Vehicle', 1),
    ('part', 'Vehicle Part', 1)
  `);

  await connection.query(`
    INSERT IGNORE INTO product_units (code, name, is_system) VALUES
    ('unit', 'Unit', 1),
    ('pcs', 'Pieces (pcs)', 1),
    ('set', 'Set', 1),
    ('box', 'Box', 1),
    ('kg', 'Kilogram (kg)', 1),
    ('liter', 'Liter', 1)
  `);

  // 1. Seed Locations
  if (isClean) {
    await connection.query(`
      INSERT INTO locations (code, name, type, country, city, currency, manager_name, phone) VALUES
      ('IND-HUB', 'India Main Hub', 'india_hub', 'India', 'Chennai', 'INR', 'Admin', '')
    `);
  } else {
    await connection.query(`
      INSERT INTO locations (code, name, type, country, city, currency, manager_name, phone) VALUES
      ('IND-HUB', 'India Main Hub', 'india_hub', 'India', 'Chennai', 'INR', 'Rajesh Kumar', '+91-98400-11001'),
      ('WH-1', 'Warehouse 1 - Dubai', 'warehouse', 'UAE', 'Dubai', 'USD', 'Arjun Nair', '+971-50-2201101'),
      ('WH-2', 'Warehouse 2 - Johannesburg', 'warehouse', 'South Africa', 'Johannesburg', 'USD', 'Vikram Patel', '+27-82-3302202'),
      ('WH-3', 'Warehouse 3 - Perth', 'warehouse', 'Australia', 'Perth', 'AUD', 'Suresh Babu', '+61-412-440303'),
      ('WH-4', 'Warehouse 4 - Jakarta', 'warehouse', 'Indonesia', 'Jakarta', 'USD', 'Karthik Raja', '+62-811-550404'),
      ('WH-5', 'Warehouse 5 - Lusaka', 'warehouse', 'Zambia', 'Lusaka', 'USD', 'Prakash Menon', '+260-97-660505'),
      ('MINE-1', 'Mining Area - Pilbara Site', 'mining_area', 'Australia', 'Pilbara', 'AUD', 'Deepak Verma', '+61-419-770606'),
      ('MINE-2', 'Mining Area - Copperbelt Site', 'mining_area', 'Zambia', 'Kitwe', 'USD', 'Manoj Singh', '+260-96-880707')
    `);
  }

  // 2. Seed Roles
  await connection.query(`
    INSERT INTO roles (code, name, description, permissions) VALUES
    ('owner', 'Admin', 'Full global visibility across India Hub, all 5 warehouses, mining sites, suppliers, expenses and settings', JSON_ARRAY('*')),
    ('india_manager', 'India Hub Manager', 'Manages India Hub inventory, supplier POs, receiving, dispatches to warehouses/mining and local expenses', JSON_ARRAY('dashboard:india','inventory:manage','po:manage','transfers:manage','requests:review','expenses:manage','reports:view')),
    ('warehouse_manager', 'Warehouse Manager', 'Restricted to assigned warehouse only: local stock, incoming confirmation, stock requests, WH-to-WH transfer and local expenses', JSON_ARRAY('dashboard:warehouse','inventory:view_own','requests:create','transfers:own','expenses:own'))
  `);

  // 3. Seed Users (Admin only by default; create warehouse users from Settings)
  const passwordHash = await bcrypt.hash('123456', 10);
  await connection.query(`
    INSERT INTO users (name, email, password_hash, role_id, location_id, phone) VALUES
    ('SK Gro Drill Admin', 'admin@skgrodrill.com', ?, 1, 1, '+91-98400-00001')
  `, [passwordHash]);

  // 4. Seed System Settings
  await connection.query(`
    INSERT INTO system_settings (setting_key, setting_value, description) VALUES
    ('require_serial_for_vehicles', 'true', 'Require chassis/serial number tracking for vehicle category items'),
    ('require_receive_confirmation', 'true', 'Two-step stock transfer: keep stock in-transit until destination confirms receipt'),
    ('wh_transfer_requires_owner_approval', 'false', 'If true, Warehouse-to-Warehouse transfers require Super Admin approval before dispatch'),
    ('po_prefix', 'PO-2026-', 'Auto-numbering prefix for Purchase Orders'),
    ('transfer_prefix', 'TRF-2026-', 'Auto-numbering prefix for Exports & Transfers'),
    ('request_prefix', 'REQ-2026-', 'Auto-numbering prefix for Warehouse Stock Requests'),
    ('expense_prefix', 'EXP-2026-', 'Auto-numbering prefix for Expense Entries')
  `);

  if (isClean) {
    await connection.query(`
      INSERT INTO expense_categories (code, name, expense_scope) VALUES
      ('EXP-PUR', 'Supplier Purchase & GST', 'purchase'),
      ('EXP-FRT', 'Sea / Air Freight Charges', 'export'),
      ('EXP-CUS', 'Customs Duty & Clearance', 'export'),
      ('EXP-PRT', 'Port Handling & Documentation', 'export'),
      ('EXP-TRF', 'Inter-Warehouse Transfer Freight', 'transfer'),
      ('EXP-MIN', 'Mining Site Inland Transport', 'export'),
      ('EXP-INS', 'Cargo Transit Insurance', 'export')
    `);
    console.log('Clean database initialized (Super Admin + India Main Hub + Rules + Expense Categories only)!');
    console.log('Super Admin Login (Password: 123456): admin@skgrodrill.com');
    await connection.end();
    return;
  }

  // 5. Seed Suppliers
  await connection.query(`
    INSERT INTO suppliers (code, name, contact_person, email, phone, country, city, currency, lead_time_days) VALUES
    ('SUP-01', 'Bharat Heavy Mining Equipment Ltd', 'Senthil Nathan', 'sales@bharatheavy.in', '+91-44-22558800', 'India', 'Coimbatore', 'INR', 15),
    ('SUP-02', 'Apex Hydraulic & Spares Pvt Ltd', 'Meena Iyer', 'orders@apexspares.in', '+91-80-41122334', 'India', 'Bengaluru', 'INR', 7),
    ('SUP-03', 'Global Core DrillTech GmbH', 'Hans Mueller', 'export@coredrilltech.de', '+49-89-998877', 'Germany', 'Munich', 'EUR', 25)
  `);

  // 6. Seed Products (Vehicles: Core 200, Core 1200 + Vehicle Parts)
  await connection.query(`
    INSERT INTO products (sku, name, category, vehicle_model, compatible_models, unit, requires_serial, unit_cost, currency, default_min_stock, description) VALUES
    ('VEH-C200', 'Core 200 Drilling Rig', 'vehicle', 'Core 200', 'Core 200', 'unit', 1, 4500000.00, 'INR', 2, 'Compact surface & underground core drilling vehicle'),
    ('VEH-C1200', 'Core 1200 Heavy Rig', 'vehicle', 'Core 1200', 'Core 1200', 'unit', 1, 9800000.00, 'INR', 2, 'Deep-hole heavy mining exploration rig'),
    ('PRT-HYD-200', 'Core 200 Hydraulic Pump Kit', 'part', 'Core 200', 'Core 200', 'pcs', 0, 65000.00, 'INR', 6, 'Main hydraulic pressure pump assembly for Core 200'),
    ('PRT-FIL-ALL', 'Heavy Duty Oil & Air Filter Set', 'part', 'Core 200 / Core 1200', 'Core 200, Core 1200', 'set', 0, 12500.00, 'INR', 12, 'Preventive maintenance filter pack'),
    ('PRT-DRL-1200', 'Core 1200 Diamond Drill Head', 'part', 'Core 1200', 'Core 1200', 'pcs', 0, 240000.00, 'INR', 4, 'High-torque diamond bit head for Core 1200'),
    ('PRT-TRK-200', 'Core 200 Crawler Track Chain', 'part', 'Core 200', 'Core 200', 'set', 0, 185000.00, 'INR', 3, 'Reinforced steel crawler track pair')
  `);

  // 7. Seed Inventory Stock across India Hub, 5 Warehouses & Mining Areas
  await connection.query(`
    INSERT INTO inventory_stock (location_id, product_id, available_qty, in_transit_qty, min_stock_level) VALUES
    -- India Main Hub (loc 1)
    (1, 1, 3, 0, 3),
    (1, 2, 1, 0, 2),
    (1, 3, 8, 0, 6),
    (1, 4, 24, 0, 15),
    (1, 5, 2, 0, 4),
    (1, 6, 4, 0, 4),
    -- WH-1 Dubai (loc 2)
    (2, 1, 2, 0, 2),
    (2, 2, 1, 1, 2),
    (2, 3, 4, 0, 5),
    (2, 4, 10, 0, 10),
    -- WH-2 Johannesburg (loc 3)
    (3, 1, 2, 0, 2),
    (3, 2, 2, 0, 2),
    (3, 3, 2, 3, 4),
    (3, 5, 3, 0, 3),
    -- WH-3 Perth (loc 4)
    (4, 1, 1, 0, 2),
    (4, 2, 2, 0, 2),
    (4, 4, 14, 0, 10),
    (4, 6, 2, 0, 3),
    -- WH-4 Jakarta (loc 5)
    (5, 1, 2, 0, 2),
    (5, 3, 5, 0, 4),
    (5, 4, 8, 0, 10),
    -- WH-5 Lusaka (loc 6)
    (6, 2, 1, 0, 2),
    (6, 4, 6, 0, 8),
    (6, 5, 1, 0, 3),
    -- Mining Area 1 Pilbara (loc 7)
    (7, 1, 1, 0, 0),
    (7, 4, 4, 0, 0),
    -- Mining Area 2 Copperbelt (loc 8)
    (8, 2, 1, 0, 0),
    (8, 5, 2, 0, 0)
  `);

  // 8. Seed Serialized Vehicle Units (matching stock counts above!)
  await connection.query(`
    INSERT INTO vehicle_units (product_id, chassis_no, engine_no, serial_no, current_location_id, status) VALUES
    -- Core 200 (product 1)
    (1, 'C200-IND-001', 'ENG-200-101', 'SN-C200-01', 1, 'in_stock'),
    (1, 'C200-IND-002', 'ENG-200-102', 'SN-C200-02', 1, 'in_stock'),
    (1, 'C200-IND-003', 'ENG-200-103', 'SN-C200-03', 1, 'in_stock'),
    (1, 'C200-WH1-004', 'ENG-200-104', 'SN-C200-04', 2, 'in_stock'),
    (1, 'C200-WH1-005', 'ENG-200-105', 'SN-C200-05', 2, 'in_stock'),
    (1, 'C200-WH2-006', 'ENG-200-106', 'SN-C200-06', 3, 'in_stock'),
    (1, 'C200-WH2-007', 'ENG-200-107', 'SN-C200-07', 3, 'in_stock'),
    (1, 'C200-WH3-008', 'ENG-200-108', 'SN-C200-08', 4, 'in_stock'),
    (1, 'C200-WH4-009', 'ENG-200-109', 'SN-C200-09', 5, 'in_stock'),
    (1, 'C200-WH4-010', 'ENG-200-110', 'SN-C200-10', 5, 'in_stock'),
    (1, 'C200-M1-011',  'ENG-200-111', 'SN-C200-11', 7, 'deployed_mining'),
    -- Core 1200 (product 2)
    (2, 'C1200-IND-001', 'ENG-1200-201', 'SN-C1200-01', 1, 'in_stock'),
    (2, 'C1200-WH1-002', 'ENG-1200-202', 'SN-C1200-02', 2, 'in_stock'),
    (2, 'C1200-TRN-003', 'ENG-1200-203', 'SN-C1200-03', 2, 'in_transit'),
    (2, 'C1200-WH2-004', 'ENG-1200-204', 'SN-C1200-04', 3, 'in_stock'),
    (2, 'C1200-WH2-005', 'ENG-1200-205', 'SN-C1200-05', 3, 'in_stock'),
    (2, 'C1200-WH3-006', 'ENG-1200-206', 'SN-C1200-06', 4, 'in_stock'),
    (2, 'C1200-WH3-007', 'ENG-1200-207', 'SN-C1200-07', 4, 'in_stock'),
    (2, 'C1200-WH5-008', 'ENG-1200-208', 'SN-C1200-08', 6, 'in_stock'),
    (2, 'C1200-M2-009',  'ENG-1200-209', 'SN-C1200-09', 8, 'deployed_mining')
  `);

  // 9. Seed Purchase Orders (Ordered, In Transit, Received)
  await connection.query(`
    INSERT INTO purchase_orders (po_number, supplier_id, destination_location_id, status, order_date, expected_date, received_date, currency, total_amount, notes, created_by) VALUES
    ('PO-2026-0001', 1, 1, 'received', '2026-10-10', '2026-10-25', '2026-10-24', 'INR', 18800000.00, 'Initial Q4 Core 200 & Core 1200 procurement', 1),
    ('PO-2026-0002', 1, 1, 'ordered', '2026-11-28', '2026-12-14', NULL, 'INR', 19600000.00, 'Replenish Core 1200 units for India & Lusaka', 1),
    ('PO-2026-0003', 2, 1, 'in_transit', '2026-11-25', '2026-12-05', NULL, 'INR', 870000.00, 'Hydraulic pumps & diamond heads on truck to Chennai Hub', 1)
  `);

  await connection.query(`
    INSERT INTO po_items (po_id, product_id, ordered_qty, received_qty, unit_cost, line_total) VALUES
    (1, 1, 2, 2, 4500000.00, 9000000.00),
    (1, 2, 1, 1, 9800000.00, 9800000.00),
    (2, 2, 2, 0, 9800000.00, 19600000.00),
    (3, 3, 6, 0, 65000.00, 390000.00),
    (3, 5, 2, 0, 240000.00, 480000.00)
  `);

  // 10. Seed Stock Requests (Indents from Warehouses)
  await connection.query(`
    INSERT INTO stock_requests (request_number, requesting_location_id, target_source_location_id, status, priority, needed_by, notes, requested_by) VALUES
    ('REQ-2026-0001', 4, 1, 'pending', 'urgent', '2026-12-18', 'Need 1 Core 200 rig and filter kits for Perth mining client', 1),
    ('REQ-2026-0002', 6, 1, 'pending', 'normal', '2026-12-22', 'Low on Core 1200 drill heads at Lusaka warehouse', 1)
  `);

  await connection.query(`
    INSERT INTO stock_request_items (request_id, product_id, requested_qty) VALUES
    (1, 1, 1),
    (1, 4, 6),
    (2, 5, 2),
    (2, 4, 4)
  `);

  // 11. Seed Transfers (Exports, Mining Dispatches, WH-to-WH)
  await connection.query(`
    INSERT INTO transfers (transfer_number, transfer_type, from_location_id, to_location_id, status, dispatch_date, expected_arrival_date, received_date, transport_mode, tracking_number, container_or_awb, notes, created_by, received_by) VALUES
    ('TRF-2026-0001', 'india_to_warehouse', 1, 2, 'in_transit', '2026-11-26', '2026-12-08', NULL, 'sea', 'MAEU-9834112', 'CONT-DXB-40HC-11', 'Core 1200 rig export to Dubai Warehouse 1', 1, NULL),
    ('TRF-2026-0002', 'warehouse_to_warehouse', 2, 3, 'in_transit', '2026-11-29', '2026-12-06', NULL, 'air', 'EK-CARGO-7712', 'AWB-176-884122', 'Urgent hydraulic pump kits transferred from Dubai to Johannesburg', 1, NULL),
    ('TRF-2026-0003', 'india_to_mining', 1, 7, 'received', '2026-11-05', '2026-11-18', '2026-11-18', 'sea', 'MSC-5521004', 'CONT-PIL-20GP-09', 'Direct dispatch to Pilbara Mining Area', 1, 1)
  `);

  await connection.query(`
    INSERT INTO transfer_items (transfer_id, product_id, sent_qty, received_qty, serial_numbers) VALUES
    (1, 2, 1, 0, JSON_ARRAY('C1200-TRN-003')),
    (2, 3, 3, 0, NULL),
    (3, 1, 1, 1, JSON_ARRAY('C200-M1-011')),
    (3, 4, 4, 4, NULL)
  `);

  // 12. Seed Expense Categories & Expenses
  await connection.query(`
    INSERT INTO expense_categories (code, name, expense_scope) VALUES
    ('EXP-PUR', 'Supplier Purchase & GST', 'purchase'),
    ('EXP-FRT', 'Sea / Air Freight Charges', 'export'),
    ('EXP-CUS', 'Customs Duty & Clearance', 'export'),
    ('EXP-PRT', 'Port Handling & Documentation', 'export'),
    ('EXP-TRF', 'Inter-Warehouse Transfer Freight', 'transfer'),
    ('EXP-MIN', 'Mining Site Inland Transport', 'export'),
    ('EXP-INS', 'Cargo Transit Insurance', 'export')
  `);

  await connection.query(`
    INSERT INTO expenses (expense_number, category_id, location_id, po_id, transfer_id, expense_date, amount, currency, exchange_rate_to_inr, amount_inr, vendor_or_payee, invoice_ref, notes, created_by) VALUES
    ('EXP-2026-0001', 1, 1, 1, NULL, '2026-10-24', 18800000.00, 'INR', 1.0000, 18800000.00, 'Bharat Heavy Mining Equipment Ltd', 'INV-BHM-901', 'PO-2026-0001 vehicle purchase settlement', 1),
    ('EXP-2026-0002', 2, 1, NULL, 1, '2026-11-26', 3200.00, 'USD', 84.5000, 270400.00, 'Maersk Line India', 'BL-MAEU-441', 'Ocean freight Chennai to Jebel Ali (Dubai WH-1)', 1),
    ('EXP-2026-0003', 3, 2, NULL, 1, '2026-11-27', 1450.00, 'USD', 84.5000, 122525.00, 'Dubai Customs Broker', 'CUS-DXB-209', 'Import clearance pre-filing for Core 1200', 1),
    ('EXP-2026-0004', 5, 2, NULL, 2, '2026-11-29', 890.00, 'USD', 84.5000, 75205.00, 'Emirates SkyCargo', 'AWB-176-884122', 'Air freight WH-1 Dubai to WH-2 Johannesburg', 1),
    ('EXP-2026-0005', 6, 7, NULL, 3, '2026-11-18', 6500.00, 'AUD', 55.2000, 358800.00, 'Pilbara Heavy Haulage', 'PHH-3310', 'Low-loader transport from port to Pilbara Mine', 1)
  `);

  // 13. Seed Initial Stock Ledger & Audit Log
  await connection.query(`
    INSERT INTO stock_ledger (location_id, product_id, movement_type, qty_change, reference_type, reference_id, reference_code, remarks, created_by) VALUES
    (1, 1, 'po_receipt', 2, 'purchase_order', 1, 'PO-2026-0001', 'Received 2x Core 200 at India Hub', 1),
    (1, 2, 'po_receipt', 1, 'purchase_order', 1, 'PO-2026-0001', 'Received 1x Core 1200 at India Hub', 1),
    (1, 2, 'transfer_out', -1, 'transfer', 1, 'TRF-2026-0001', 'Exported 1x Core 1200 to Dubai WH-1', 1),
    (2, 3, 'transfer_out', -3, 'transfer', 2, 'TRF-2026-0002', 'Transferred 3x Hydraulic Pump Kits to WH-2', 1),
    (7, 1, 'transfer_in', 1, 'transfer', 3, 'TRF-2026-0003', 'Direct dispatch Core 200 received at Pilbara Mine', 1)
  `);

  await connection.query(`
    INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details) VALUES
    (1, 'SK Gro Drill Admin', 'SEED_INITIALIZED', 'system', 1, 'Initialized SK Gro Drill database with India Hub, 5 Warehouses, 2 Mining Areas and sample operations')
  `);

  console.log('Database initialized and seeded successfully!');
  console.log('Super Admin Login (Password: 123456):');
  console.log('  Admin : admin@skgrodrill.com');
  console.log('Create separate Warehouse users anytime from Settings -> Users, Roles & Permissions.');
  await connection.end();
}

initDb().catch((err) => {
  console.error('Database initialization failed:', err.message);
  process.exit(1);
});
