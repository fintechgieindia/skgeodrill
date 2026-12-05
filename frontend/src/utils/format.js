import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function formatINR(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(num);
}

export function formatCurrency(amount, currency = 'INR') {
  const num = Number(amount || 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2
    }).format(num);
  } catch {
    return `${currency} ${num.toLocaleString()}`;
  }
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const raw = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dt = new Date(raw);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toLocaleDateString('en-CA');
  }
  return raw.slice(0, 10);
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return String(dateStr);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

export function downloadCSV(filename, rows) {
  if (!rows || !rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Parses CSV text (handles quoted commas, escaped quotes, BOM, CRLF/LF) into objects keyed by header.
 */
export function parseCSV(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? '';
    });
    return obj;
  });
}

/**
 * Generates and downloads a styled PDF table document with auto A4/A3 sizing.
 */
function getSavedCompany() {
  try {
    const raw = localStorage.getItem('di_company');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function downloadPDF({
  title,
  subtitle,
  summary,
  columns,
  rows,
  columnStyles = {},
  filename = 'export.pdf'
}) {
  const co = getSavedCompany();
  const brandName = co.company_name || 'SK Geo Drill';
  const resolvedTitle = title
    ? title.replace(/^SK (Gro|Geo) Drill\b/i, brandName)
    : `${brandName} Report`;
  const isWide = columns.length > 11;
  const orientation = columns.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: isWide ? 'a3' : 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = isWide ? 10 : 12;

  // Clean header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(resolvedTitle, marginX, 10);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(subtitle, marginX, 16.5);
  }

  let startY = 26;
  if (summary) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(summary, marginX, 27);
    startY = 31;
  }

  autoTable(doc, {
    startY,
    margin: { left: marginX, right: marginX, bottom: 12 },
    head: [columns],
    body: rows,
    theme: 'grid',
    styles: {
      fontSize: isWide ? 7.5 : 8,
      cellPadding: isWide ? 2 : 2.4,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: isWide ? 7.5 : 8,
      halign: 'left'
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles,
    didDrawPage: (data) => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${brandName} • Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - marginX,
        doc.internal.pageSize.getHeight() - 5,
        { align: 'right' }
      );
    }
  });
  doc.save(filename);
}

function formatPdfMoney(value, currency = 'INR') {
  const num = Number(value || 0);
  const formatted = num.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return `${currency || 'INR'} ${formatted}`;
}

/**
 * Generates and downloads a formatted Purchase Order / Invoice PDF for a PO.
 */
export function downloadPOInvoicePDF(po) {
  if (!po) return;
  const co = getSavedCompany();
  const brandName = co.company_name || 'SK Geo Drill';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const currency = po.currency || 'INR';
  const items = po.items || [];
  const calcSubtotal = items.reduce((s, it) => s + Number(it.ordered_qty || 0) * Number(it.unit_cost || 0), 0);
  const calcGst = items.reduce(
    (s, it) => s + (Number(it.ordered_qty || 0) * Number(it.unit_cost || 0) * Number(it.gst_percent || 0)) / 100,
    0
  );
  const subtotalAmt = Number(po.subtotal_amount || 0) > 0 ? Number(po.subtotal_amount) : calcSubtotal;
  const gstAmt = Number(po.gst_amount || 0) > 0 ? Number(po.gst_amount) : calcGst;
  const gstPct = Number(po.gst_percent || 0);
  const totalAmt = Number(po.total_amount || 0);
  const receivedAmt = items.reduce(
    (s, it) => s + Number(it.received_qty || 0) * Number(it.unit_cost || 0) * (1 + Number(it.gst_percent || 0) / 100),
    0
  );
  const pendingAmt = Math.max(0, totalAmt - receivedAmt);

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(brandName.toUpperCase(), 14, 14);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(co.tagline || 'Drilling Vehicles & Spare Parts Inventory ERP', 14, 20);
  doc.text('Purchase Order & Supplier Invoice Document', 14, 25);

  // Right side PO badge
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('PURCHASE ORDER', 196, 13, { align: 'right' });
  doc.setFontSize(11);
  doc.setTextColor(96, 165, 250);
  doc.text(po.po_number || '', 196, 20, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Status: ${String(po.status || '').replace(/_/g, ' ').toUpperCase()}`, 196, 26, { align: 'right' });

  // Supplier & Delivery Info Boxes
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 38, 88, 36, 2, 2, 'FD');
  doc.roundedRect(108, 38, 88, 36, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(37, 99, 235);
  doc.text('SUPPLIER / VENDOR', 18, 44);
  doc.text('DELIVER TO / BUYER', 112, 44);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(po.supplier_name || '-', 18, 50);
  doc.text(`${brandName} - ${po.destination_name || 'India Main Hub'}`, 112, 50);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const supLines = [
    po.supplier_code ? `Code: ${po.supplier_code}` : null,
    po.supplier_contact ? `Attn: ${po.supplier_contact}` : null,
    [po.supplier_phone, po.supplier_email].filter(Boolean).join(' | ') || null,
    [po.supplier_address, po.supplier_city, po.supplier_country].filter(Boolean).join(', ') || null
  ].filter(Boolean);
  doc.text(supLines.slice(0, 4), 18, 55, { maxWidth: 80 });

  const destLines = [
    [po.destination_address, po.destination_city, po.destination_country].filter(Boolean).join(', ') || 'Primary Stock Receiving Hub',
    `Order Date: ${formatDate(po.order_date)}`,
    `Expected ETA: ${formatDate(po.expected_date)}`,
    po.received_date ? `Received: ${formatDateTime(po.received_date)}` : null
  ].filter(Boolean);
  doc.text(destLines.slice(0, 4), 112, 55, { maxWidth: 80 });

  // Line Items Table
  const rows = items.map((it, idx) => {
    const ord = Number(it.ordered_qty || 0);
    const rec = Number(it.received_qty || 0);
    const cost = Number(it.unit_cost || 0);
    const itemGstPct = Number(it.gst_percent || 0);
    const base = ord * cost;
    const itemGstAmt = Number(it.gst_amount || 0) > 0 ? Number(it.gst_amount) : (base * itemGstPct) / 100;
    const lineGrand = base + itemGstAmt;
    return [
      idx + 1,
      it.sku || '-',
      it.product_name || '-',
      `${ord} ${it.unit || 'pcs'}`,
      rec,
      formatPdfMoney(cost, currency),
      `${itemGstPct}%`,
      formatPdfMoney(itemGstAmt, currency),
      formatPdfMoney(lineGrand, currency)
    ];
  });

  autoTable(doc, {
    startY: 80,
    head: [['#', 'SKU', 'Product', 'Ord', 'Rec', 'Unit Cost', 'GST %', 'GST Amt', 'Line Total']],
    body: rows,
    styles: { fontSize: 7.5, cellPadding: 2.2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 22 },
      3: { halign: 'right', cellWidth: 16 },
      4: { halign: 'right', cellWidth: 10 },
      5: { halign: 'right', cellWidth: 25 },
      6: { halign: 'right', cellWidth: 13 },
      7: { halign: 'right', cellWidth: 23 },
      8: { halign: 'right', cellWidth: 27, fontStyle: 'bold' }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 120) + 6;

  // Notes on left
  if (po.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Notes / Terms:', 14, finalY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(String(po.notes), 14, finalY + 10, { maxWidth: 96 });
  }

  // Totals Summary Box on right
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(116, finalY, 80, 38, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Taxable Subtotal:', 120, finalY + 7);
  doc.text(`GST (${gstPct}%):`, 120, finalY + 13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('PO Grand Total:', 120, finalY + 20);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(5, 150, 105);
  doc.text('Received Value:', 120, finalY + 27);
  doc.setTextColor(217, 119, 6);
  doc.text('Pending Value:', 120, finalY + 33);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatPdfMoney(subtotalAmt, currency), 192, finalY + 7, { align: 'right' });
  doc.text(formatPdfMoney(gstAmt, currency), 192, finalY + 13, { align: 'right' });
  doc.text(formatPdfMoney(totalAmt, currency), 192, finalY + 20, { align: 'right' });
  doc.setTextColor(5, 150, 105);
  doc.text(formatPdfMoney(receivedAmt, currency), 192, finalY + 27, { align: 'right' });
  doc.setTextColor(217, 119, 6);
  doc.text(formatPdfMoney(pendingAmt, currency), 192, finalY + 33, { align: 'right' });

  // Footer
  const footerY = Math.min(282, finalY + 48);
  doc.setDrawColor(226, 232, 240);
  doc.line(14, footerY - 6, 196, footerY - 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Created By: ${po.created_by_name || `${brandName} Admin`}`, 14, footerY);
  doc.text(`Generated: ${formatDateTime(new Date().toISOString())}`, 196, footerY, { align: 'right' });

  doc.save(`${po.po_number || 'purchase-order'}-invoice.pdf`);
}

/**
 * Normalizes a hex color string (#RGB / #RRGGBB) or CSS color name / rgb() to #RRGGBB, or returns null.
 */
export function normalizeHexInput(val) {
  if (!val) return null;
  const raw = String(val).trim();
  if (!raw) return null;

  let hex = raw.startsWith('#') ? raw : (/^[0-9A-Fa-f]{3}$|^[0-9A-Fa-f]{6}$/.test(raw) ? `#${raw}` : raw);
  if (/^#[0-9A-Fa-f]{3}$/.test(hex)) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`.toUpperCase();
  }
  if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    return hex.toUpperCase();
  }

  if (typeof document !== 'undefined') {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#010203';
      ctx.fillStyle = raw;
      const resolved = ctx.fillStyle;
      if (resolved && /^#[0-9A-Fa-f]{6}$/.test(resolved) && (resolved !== '#010203' || raw.toLowerCase() === '#010203')) {
        return resolved.toUpperCase();
      }
    }
  }
  return null;
}

/**
 * Returns true if a hex color has light luminance (requiring dark foreground text).
 */
export function isLightHexColor(hex) {
  const clean = normalizeHexInput(hex) || '#0F172A';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}
