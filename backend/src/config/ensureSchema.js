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

  await pool.query(`ALTER TABLE locations MODIFY COLUMN type VARCHAR(60) NOT NULL`);
  await pool.query(`ALTER TABLE products MODIFY COLUMN category VARCHAR(60) NOT NULL`);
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
  await pool.query(`UPDATE purchase_orders SET subtotal_amount = total_amount WHERE subtotal_amount = 0 AND total_amount > 0`);
  await pool.query(`UPDATE roles SET name = 'Admin' WHERE code = 'owner' AND name = 'Super Admin'`);
}

module.exports = { ensureSchema };
