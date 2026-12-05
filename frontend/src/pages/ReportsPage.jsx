import React, { useEffect, useState } from 'react';
import { BarChart3, FileSpreadsheet, FileText } from 'lucide-react';
import api from '../api/client';
import { downloadCSV, downloadPDF, formatINR } from '../utils/format';

const REPORT_CONFIG = {
  stock: { title: 'Product Report', endpoint: '/reports/stock', filename: 'product_report' },
  transfers: { title: 'Transfer & Dispatch Report', endpoint: '/reports/transfers', filename: 'transfer_report' },
  procurement: { title: 'Supplier Purchase Order Report', endpoint: '/reports/procurement', filename: 'procurement_report' },
  expenses: { title: 'Expense & Logistics Report', endpoint: '/reports/expenses', filename: 'expense_report' }
};

export default function ReportsPage({ type }) {
  const cfg = REPORT_CONFIG[type] || REPORT_CONFIG.stock;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ transfer_type: '', status: '', start_date: '', end_date: '' });

  const load = () => {
    setLoading(true);
    const params = {};
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params[k] = v;
    });
    api.get(cfg.endpoint, { params })
      .then((res) => setRows(res.data.rows || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setFilters({ transfer_type: '', status: '', start_date: '', end_date: '' });
  }, [type]);

  useEffect(() => {
    load();
  }, [type, filters]);

  const columns = rows.length ? Object.keys(rows[0]) : [];

  const handleExportCSV = () => {
    if (!rows.length) return;
    downloadCSV(`${cfg.filename}.csv`, rows.map((r, i) => ({ s_no: i + 1, ...r })));
  };

  const handleExportPDF = () => {
    if (!rows.length) return;
    const fmtNum = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmtStatus = (s) => String(s || '-').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

    if (type === 'procurement') {
      const subSum = rows.reduce((s, r) => s + Number(r.subtotal_amount || 0), 0);
      const gstSum = rows.reduce((s, r) => s + Number(r.gst_amount || 0), 0);
      const totSum = rows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
      const recSum = rows.reduce((s, r) => s + Number(r.received_amount || 0), 0);
      const pendSum = rows.reduce((s, r) => s + Number(r.pending_amount || 0), 0);
      const baseProcKeys = new Set([
        'po_number', 'status', 'supplier_name', 'destination_name', 'order_date', 'expected_date',
        'received_date', 'ordered_qty', 'received_qty', 'pending_qty', 'currency',
        'subtotal_amount', 'gst_percent', 'gst_amount', 'total_amount', 'received_amount', 'pending_amount'
      ]);
      const extraProcKeys = columns.filter((c) => !baseProcKeys.has(c));

      downloadPDF({
        title: `SK Geo Drill - ${cfg.title}`,
        subtitle: `Generated on ${new Date().toLocaleString('en-IN')} | Total Records: ${rows.length}`,
        summary: `Subtotal: INR ${fmtNum(subSum)}  |  GST: INR ${fmtNum(gstSum)}  |  Total: INR ${fmtNum(totSum)}  |  Received: INR ${fmtNum(recSum)}  |  Pending: INR ${fmtNum(pendSum)}`,
        columns: [
          'S.No', 'PO Number', 'Status', 'Supplier', 'Destination', 'Order Date', 'ETA', 'Received Date', 'Ord', 'Rec', 'Pend', 'Curr', 'Subtotal', 'GST %', 'GST Amt', 'Total Amt', 'Received Amt', 'Pending Amt',
          ...extraProcKeys.map((k) => k.replace(/^cf_/, '').replace(/_/g, ' ').toUpperCase())
        ],
        rows: rows.map((r, i) => [
          i + 1,
          r.po_number || '-',
          fmtStatus(r.status),
          r.supplier_name || '-',
          r.destination_name || '-',
          r.order_date || '-',
          r.expected_date || '-',
          r.received_date || '-',
          r.ordered_qty ?? 0,
          r.received_qty ?? 0,
          r.pending_qty ?? 0,
          r.currency || 'INR',
          fmtNum(r.subtotal_amount),
          `${Number(r.gst_percent || 0)}%`,
          fmtNum(r.gst_amount),
          fmtNum(r.total_amount),
          fmtNum(r.received_amount),
          fmtNum(r.pending_amount),
          ...extraProcKeys.map((k) => (r[k] === null || r[k] === undefined || r[k] === '' ? '-' : String(r[k])))
        ]),
        columnStyles: {
          0: { halign: 'center', cellWidth: 'wrap' },
          1: { cellWidth: 'wrap', fontStyle: 'bold' },
          2: { cellWidth: 'wrap' },
          5: { cellWidth: 'wrap' },
          6: { cellWidth: 'wrap' },
          7: { cellWidth: 'wrap' },
          8: { halign: 'right', cellWidth: 'wrap' },
          9: { halign: 'right', cellWidth: 'wrap' },
          10: { halign: 'right', cellWidth: 'wrap' },
          11: { halign: 'center', cellWidth: 'wrap' },
          12: { halign: 'right', cellWidth: 'wrap' },
          13: { halign: 'right', cellWidth: 'wrap' },
          14: { halign: 'right', cellWidth: 'wrap' },
          15: { halign: 'right', cellWidth: 'wrap', fontStyle: 'bold' },
          16: { halign: 'right', cellWidth: 'wrap' },
          17: { halign: 'right', cellWidth: 'wrap' }
        },
        filename: `${cfg.filename}.pdf`
      });
      return;
    }

    downloadPDF({
      title: `SK Geo Drill - ${cfg.title}`,
      subtitle: `Generated on ${new Date().toLocaleString('en-IN')} | Total Records: ${rows.length}`,
      columns: ['S.No', ...columns.map((c) => c.replace(/_/g, ' ').toUpperCase())],
      rows: rows.map((r, i) => [
        i + 1,
        ...columns.map((c) => {
          const v = r[c];
          if (v === null || v === undefined || v === '') return '-';
          if (c.includes('amount') || c.includes('value') || c.includes('cost')) return fmtNum(v);
          return String(v);
        })
      ]),
      columnStyles: { 0: { halign: 'center', cellWidth: 'wrap' } },
      filename: `${cfg.filename}.pdf`
    });
  };

  // Summary totals per report type
  const summaryCards = () => {
    if (type === 'procurement') {
      const subtotal = rows.reduce((s, r) => s + Number(r.subtotal_amount || 0), 0);
      const gst = rows.reduce((s, r) => s + Number(r.gst_amount || 0), 0);
      const total = rows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
      const recv = rows.reduce((s, r) => s + Number(r.received_amount || 0), 0);
      const pend = rows.reduce((s, r) => s + Number(r.pending_amount || 0), 0);
      return [
        { label: 'Total Subtotal (No GST)', value: formatINR(subtotal), cls: 'text-slate-700' },
        { label: 'Total GST Amount', value: formatINR(gst), cls: 'text-indigo-700' },
        { label: 'Total PO Amount (incl. GST)', value: formatINR(total), cls: 'text-slate-900' },
        { label: 'Total Received Amount', value: formatINR(recv), cls: 'text-emerald-700' },
        { label: 'Total Pending Amount', value: formatINR(pend), cls: 'text-amber-700' }
      ];
    }
    if (type === 'stock') {
      const totalVal = rows.reduce((s, r) => s + Number(r.stock_value_inr || 0), 0);
      const totalQty = rows.reduce((s, r) => s + Number(r.available_qty || 0), 0);
      return [
        { label: 'Total Available Units', value: totalQty, cls: 'text-blue-700' },
        { label: 'Total Stock Value (INR)', value: formatINR(totalVal), cls: 'text-slate-900' }
      ];
    }
    if (type === 'transfers') {
      const sentSum = rows.reduce((s, r) => s + Number(r.sent_qty || 0), 0);
      const recvSum = rows.reduce((s, r) => s + Number(r.received_qty || 0), 0);
      const dmgSum = rows.reduce((s, r) => s + Number(r.damaged_qty || 0), 0);
      const expSum = rows.reduce((s, r) => s + Number(r.logistics_expense_inr || 0), 0);
      return [
        { label: 'Total Transfers', value: rows.length, cls: 'text-slate-900' },
        { label: 'Total Sent Qty', value: sentSum, cls: 'text-blue-700' },
        { label: 'Total Received Qty', value: recvSum, cls: 'text-emerald-700' },
        { label: 'Total Damaged Qty', value: dmgSum, cls: 'text-rose-600' },
        { label: 'Logistics Expenses (INR)', value: formatINR(expSum), cls: 'text-amber-700' }
      ];
    }
    const totalExp = rows.reduce((s, r) => s + Number(r.amount_inr || 0), 0);
    return [{ label: 'Total Expenses (INR)', value: formatINR(totalExp), cls: 'text-slate-900' }];
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />
            {cfg.title}
          </h1>
          <p className="text-xs text-slate-500">Live database report ready to export as CSV / Excel or PDF.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!rows.length}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export CSV / Excel
          </button>
          <button
            type="button"
            disabled={!rows.length}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
          >
            <FileText className="w-4 h-4" /> Export PDF
          </button>
        </div>
      </div>

      {/* Filters for Transfer, PO & Expense reports */}
      {(type === 'transfers' || type === 'procurement' || type === 'expenses') && (
        <div className={`bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 gap-3 ${type === 'transfers' ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
          {type === 'transfers' && (
            <select
              value={filters.transfer_type}
              onChange={(e) => setFilters((f) => ({ ...f, transfer_type: e.target.value }))}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Transfer Types</option>
              <option value="india_to_warehouse">India → Warehouse</option>
              <option value="india_to_mining">India → Mining</option>
              <option value="warehouse_to_warehouse">Warehouse ↔ Warehouse</option>
            </select>
          )}
          {(type === 'procurement' || type === 'transfers') && (
            <select
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              {type === 'transfers' ? (
                <>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="approved">Approved</option>
                  <option value="in_transit">In Transit</option>
                  <option value="received">Received</option>
                  <option value="received_with_discrepancy">Received With Discrepancy</option>
                  <option value="cancelled">Cancelled</option>
                </>
              ) : (
                <>
                  <option value="ordered">Ordered</option>
                  <option value="in_transit">In Transit</option>
                  <option value="partially_received">Partially Received</option>
                  <option value="received">Received</option>
                </>
              )}
            </select>
          )}
          <input
            type="date"
            value={filters.start_date}
            onChange={(e) => setFilters((f) => ({ ...f, start_date: e.target.value }))}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            title="From Date"
          />
          <input
            type="date"
            value={filters.end_date}
            onChange={(e) => setFilters((f) => ({ ...f, end_date: e.target.value }))}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            title="To Date"
          />
          <button
            type="button"
            onClick={() => setFilters({ transfer_type: '', status: '', start_date: '', end_date: '' })}
            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-600 hover:text-slate-900"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Summary Totals */}
      {rows.length > 0 && (
        <div className={`grid grid-cols-1 gap-4 ${(type === 'procurement' || type === 'transfers') ? 'sm:grid-cols-2 lg:grid-cols-5' : 'sm:grid-cols-3'}`}>
          {summaryCards().map((c) => (
            <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">{c.label}</div>
              <div className={`text-lg font-bold mt-1 ${c.cls}`}>{c.value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Generating report...</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No records found for this report.</div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3 text-center">S.No</th>
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-3 whitespace-nowrap">{col.replace(/_/g, ' ')}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                    {columns.map((col) => (
                      <td key={col} className="px-4 py-3 whitespace-nowrap">{String(r[col] ?? '—')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
