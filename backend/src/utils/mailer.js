const nodemailer = require('nodemailer');
const pool = require('../config/db');

/**
 * Loads saved SMTP configuration from MySQL.
 */
async function getSmtpConfig() {
  const [rows] = await pool.query('SELECT * FROM smtp_settings WHERE id = 1 LIMIT 1');
  return rows[0] || null;
}

/**
 * Builds a Nodemailer transporter from a DB row or inline form payload.
 */
function createTransporter(cfg) {
  if (!cfg || !cfg.host) {
    throw new Error('SMTP host is required');
  }
  const port = Number(cfg.port || 587);
  const encryption = String(cfg.encryption || 'tls').toLowerCase();
  const isSsl = encryption === 'ssl' || port === 465;
  const requireTLS = encryption === 'tls' && !isSsl;

  const opts = {
    host: String(cfg.host).trim(),
    port,
    secure: isSsl,
    requireTLS,
    connectionTimeout: 10000,
    greetingTimeout: 10000
  };

  if (cfg.username) {
    opts.auth = {
      user: String(cfg.username).trim(),
      pass: String(cfg.password || '')
    };
  }

  return nodemailer.createTransport(opts);
}

/**
 * Replaces {{variable}} placeholders inside template text.
 */
function renderTemplate(templateStr, vars = {}) {
  return String(templateStr || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
    const val = vars[key];
    return val !== undefined && val !== null && val !== '' ? String(val) : '-';
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBodyLinesHtml(bodyText) {
  return String(bodyText || '')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '<div style="height:10px;"></div>';
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0 && colonIdx < 32 && !/^https?:/i.test(trimmed)) {
        const label = escapeHtml(line.slice(0, colonIdx).trim());
        const val = escapeHtml(line.slice(colonIdx + 1).trim());
        if (val) {
          return `<div style="margin:3px 0;color:#1e293b;"><strong style="color:#0f172a;">${label}:</strong> ${val}</div>`;
        }
      }
      return `<div style="margin:3px 0;color:#1e293b;">${escapeHtml(line)}</div>`;
    })
    .join('');
}

function buildNotificationHtml({ company, subject, bodyText }) {
  const brand = escapeHtml(company?.company_name || 'SK Geo Drill');
  const tagline = escapeHtml(company?.tagline || 'Vehicle & Export ERP');
  const accentColor = escapeHtml(company?.sidebar_accent_color || '#2563EB');
  const formattedBody = formatBodyLinesHtml(bodyText);

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;background:#ffffff;color:#1e293b;font-size:14px;line-height:1.65;padding:8px 4px;">
      <div style="padding-bottom:10px;margin-bottom:16px;border-bottom:2px solid ${accentColor};">
        <span style="font-size:16px;font-weight:700;color:#0f172a;">${brand}</span>
        <span style="font-size:12px;color:#64748b;margin-left:8px;">— ${tagline}</span>
      </div>

      <div style="margin-bottom:8px;">
        ${formattedBody}
      </div>
    </div>
  `;
}

function parseRecipientEmails(raw) {
  return String(raw || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
}

/**
 * Sends an email using the saved and enabled SMTP configuration.
 */
async function sendMail({ to, subject, text, html, replyTo }) {
  const cfg = await getSmtpConfig();
  if (!cfg || !cfg.is_enabled) {
    throw new Error('SMTP email sending is disabled in Settings.');
  }
  const transporter = createTransporter(cfg);
  const fromName = cfg.from_name || 'SK Geo Drill ERP';
  const fromEmail = cfg.from_email || cfg.username;
  if (!fromEmail) {
    throw new Error('From Email is not configured in SMTP Settings.');
  }
  return transporter.sendMail({
    from: `"${fromName}" <${fromEmail}>`,
    to,
    replyTo: replyTo || cfg.reply_to || undefined,
    subject,
    text,
    html
  });
}

/**
 * Non-blocking event notification sender using saved Notification Template + SMTP settings.
 */
function triggerNotification(templateKey, vars = {}, extraRecipients = []) {
  setImmediate(async () => {
    try {
      const cfg = await getSmtpConfig();
      if (!cfg || !cfg.is_enabled) return;

      const [tplRows] = await pool.query(
        'SELECT * FROM notification_templates WHERE template_key = ? AND is_enabled = 1 LIMIT 1',
        [templateKey]
      );
      if (!tplRows.length) return;
      const tpl = tplRows[0];

      const [coRows] = await pool.query('SELECT company_name, tagline, sidebar_color, email FROM company_settings WHERE id = 1 LIMIT 1');
      const company = coRows[0] || { company_name: 'SK Geo Drill', tagline: 'Vehicle & Export ERP', sidebar_color: '#0F172A', email: '' };

      let adminEmails = [];
      if (tpl.notify_admin !== 0) {
        const [adminRows] = await pool.query(
          `SELECT u.email FROM users u
           JOIN roles r ON u.role_id = r.id
           WHERE r.code = 'owner' AND u.is_active = 1`
        );
        adminEmails = [
          ...adminRows.map((a) => a.email),
          company.email
        ].filter(Boolean);
      }

      const recipients = [...new Set([
        ...adminEmails.flatMap(parseRecipientEmails),
        ...parseRecipientEmails(tpl.recipient_emails),
        ...(Array.isArray(extraRecipients) ? extraRecipients.flatMap(parseRecipientEmails) : [])
      ])];
      if (!recipients.length) return;

      const mergedVars = { company_name: company.company_name || 'SK Geo Drill', ...vars };
      const subject = renderTemplate(tpl.subject, mergedVars);
      const text = renderTemplate(tpl.body, mergedVars);
      const html = buildNotificationHtml({ company, subject, bodyText: text });

      try {
        await sendMail({
          to: recipients.join(', '),
          subject,
          text,
          html
        });
        await pool.query(
          `INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details)
           VALUES (NULL, 'System Mailer', 'EMAIL_NOTIFICATION_SENT', 'notification_template', ?, ?)`,
          [tpl.id, `${templateKey} -> ${recipients.join(', ')}`]
        );
      } catch (sendErr) {
        await pool.query(
          `INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details)
           VALUES (NULL, 'System Mailer', 'EMAIL_NOTIFICATION_FAILED', 'notification_template', ?, ?)`,
          [tpl.id, `${templateKey}: ${sendErr.message}`]
        ).catch(() => {});
        console.warn(`[Notification ${templateKey}] send failed:`, sendErr.message);
      }
    } catch (err) {
      console.warn(`[Notification ${templateKey}] skipped/failed:`, err.message);
    }
  });
}

function notifyTransfer(transferId, templateKey, actorName) {
  setImmediate(async () => {
    try {
      const [rows] = await pool.query(`
        SELECT t.*, fl.name AS from_location, tl.name AS to_location,
               COALESCE(CONCAT(tvp.name, CASE WHEN vu.chassis_no IS NOT NULL THEN CONCAT(' (', vu.chassis_no, ')') ELSE '' END), '-') AS target_vehicle
        FROM transfers t
        JOIN locations fl ON t.from_location_id = fl.id
        JOIN locations tl ON t.to_location_id = tl.id
        LEFT JOIN vehicle_units vu ON t.target_vehicle_unit_id = vu.id
        LEFT JOIN products tvp ON COALESCE(vu.product_id, t.target_vehicle_product_id) = tvp.id
        WHERE t.id = ? LIMIT 1
      `, [transferId]);
      if (!rows.length) return;
      const tr = rows[0];
      const [itemRows] = await pool.query(`
        SELECT p.name, p.unit, ti.sent_qty, ti.serial_numbers
        FROM transfer_items ti
        JOIN products p ON ti.product_id = p.id
        WHERE ti.transfer_id = ?
      `, [transferId]);

      const itemsSummary = itemRows.map((i) => `${i.name} (${i.sent_qty} ${i.unit})`).join(', ') || '-';
      const allSerials = itemRows.flatMap((i) => {
        if (Array.isArray(i.serial_numbers)) return i.serial_numbers;
        if (typeof i.serial_numbers === 'string') {
          try { return JSON.parse(i.serial_numbers); } catch { return []; }
        }
        return [];
      }).filter(Boolean);

      triggerNotification(templateKey, {
        transfer_number: tr.transfer_number,
        transfer_type: tr.transfer_type,
        from_location: tr.from_location,
        to_location: tr.to_location,
        transport_mode: String(tr.transport_mode || '').toUpperCase(),
        dispatch_date: tr.dispatch_date ? String(tr.dispatch_date).slice(0, 10) : '-',
        expected_eta: tr.expected_arrival_date ? String(tr.expected_arrival_date).slice(0, 10) : '-',
        tracking_number: tr.tracking_number || '-',
        target_vehicle: tr.target_vehicle || '-',
        chassis_numbers: allSerials.length ? allSerials.join(', ') : '-',
        items_summary: itemsSummary,
        status: String(tr.status || '').replace(/_/g, ' ').toUpperCase(),
        received_date: tr.received_date ? new Date(tr.received_date).toLocaleString('en-IN') : '-',
        received_by: actorName || '-',
        created_by: actorName || '-'
      });
    } catch (err) {
      console.warn(`[notifyTransfer ${templateKey}] failed:`, err.message);
    }
  });
}

function notifyStockRequest(requestId, templateKey, actorName) {
  setImmediate(async () => {
    try {
      const [rows] = await pool.query(`
        SELECT sr.*, l.name AS requesting_location
        FROM stock_requests sr
        JOIN locations l ON sr.requesting_location_id = l.id
        WHERE sr.id = ? LIMIT 1
      `, [requestId]);
      if (!rows.length) return;
      const sr = rows[0];
      const [itemRows] = await pool.query(`
        SELECT p.name, p.unit, sri.requested_qty
        FROM stock_request_items sri
        JOIN products p ON sri.product_id = p.id
        WHERE sri.request_id = ?
      `, [requestId]);

      triggerNotification(templateKey, {
        request_number: sr.request_number,
        requesting_location: sr.requesting_location,
        priority: String(sr.priority || 'normal').toUpperCase(),
        needed_by: sr.needed_by ? String(sr.needed_by).slice(0, 10) : '-',
        status: String(sr.status || '').toUpperCase(),
        items_summary: itemRows.map((i) => `${i.name} (${i.requested_qty} ${i.unit})`).join(', ') || '-',
        requested_by: actorName || '-',
        reviewed_by: actorName || '-'
      });
    } catch (err) {
      console.warn(`[notifyStockRequest ${templateKey}] failed:`, err.message);
    }
  });
}

function notifyPurchaseOrder(poId, templateKey, actorName) {
  setImmediate(async () => {
    try {
      const [rows] = await pool.query(`
        SELECT po.*, s.name AS supplier_name, l.name AS destination_name
        FROM purchase_orders po
        JOIN suppliers s ON po.supplier_id = s.id
        JOIN locations l ON po.destination_location_id = l.id
        WHERE po.id = ? LIMIT 1
      `, [poId]);
      if (!rows.length) return;
      const po = rows[0];
      triggerNotification(templateKey, {
        po_number: po.po_number,
        supplier_name: po.supplier_name,
        destination_name: po.destination_name,
        order_date: po.order_date ? String(po.order_date).slice(0, 10) : '-',
        expected_date: po.expected_date ? String(po.expected_date).slice(0, 10) : '-',
        total_amount: Number(po.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        currency: po.currency || 'INR',
        status: String(po.status || '').replace(/_/g, ' ').toUpperCase(),
        received_date: po.received_date ? new Date(po.received_date).toLocaleString('en-IN') : '-',
        created_by: actorName || '-',
        received_by: actorName || '-'
      });
    } catch (err) {
      console.warn(`[notifyPurchaseOrder ${templateKey}] failed:`, err.message);
    }
  });
}

function notifyStockAdjusted({ locationId, productId, qtyDelta, remarks, actorName }) {
  setImmediate(async () => {
    try {
      const [[locRows], [prodRows]] = await Promise.all([
        pool.query('SELECT name FROM locations WHERE id = ? LIMIT 1', [locationId]),
        pool.query('SELECT name, unit FROM products WHERE id = ? LIMIT 1', [productId])
      ]);
      const deltaNum = Number(qtyDelta || 0);
      const deltaStr = `${deltaNum > 0 ? `+${deltaNum}` : deltaNum} ${prodRows[0]?.unit || ''}`.trim();
      triggerNotification('stock_adjusted', {
        location_name: locRows[0]?.name || `Location #${locationId}`,
        product_name: prodRows[0]?.name || `Product #${productId}`,
        qty_change: deltaStr,
        remarks: remarks || 'Manual stock adjustment',
        updated_by: actorName || '-'
      });
    } catch (err) {
      console.warn('[notifyStockAdjusted] failed:', err.message);
    }
  });
}

function notifyExpenseRecorded(expenseId, actorName) {
  setImmediate(async () => {
    try {
      const [rows] = await pool.query(`
        SELECT e.*, ec.name AS category_name, l.name AS location_name
        FROM expenses e
        JOIN expense_categories ec ON e.category_id = ec.id
        JOIN locations l ON e.location_id = l.id
        WHERE e.id = ? LIMIT 1
      `, [expenseId]);
      if (!rows.length) return;
      const ex = rows[0];
      triggerNotification('expense_recorded', {
        expense_number: ex.expense_number,
        category_name: ex.category_name,
        location_name: ex.location_name,
        amount: Number(ex.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        currency: ex.currency || 'INR',
        amount_inr: Number(ex.amount_inr || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        vendor_or_payee: ex.vendor_or_payee || '-',
        expense_date: ex.expense_date ? String(ex.expense_date).slice(0, 10) : '-',
        recorded_by: actorName || '-'
      });
    } catch (err) {
      console.warn('[notifyExpenseRecorded] failed:', err.message);
    }
  });
}

module.exports = {
  getSmtpConfig,
  createTransporter,
  renderTemplate,
  buildNotificationHtml,
  parseRecipientEmails,
  sendMail,
  triggerNotification,
  notifyTransfer,
  notifyStockRequest,
  notifyPurchaseOrder,
  notifyStockAdjusted,
  notifyExpenseRecorded
};
