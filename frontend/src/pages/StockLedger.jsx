import React, { useEffect, useState } from 'react';
import { Download, FileText, History } from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { downloadCSV, downloadPDF, formatDate, formatDateTime } from '../utils/format';

export default function StockLedger() {
  const [ledger, setLedger] = useState([]);
  const [movementType, setMovementType] = useState('');

  useEffect(() => {
    api.get('/inventory/ledger', { params: { movement_type: movementType } }).then((res) => {
      setLedger(res.data.ledger || []);
    });
  }, [movementType]);

  const handleExportCSV = () => {
    if (!ledger.length) return;
    const rows = ledger.map((row, idx) => ({
      s_no: idx + 1,
      date: formatDateTime(row.created_at),
      location: row.location_name,
      sku: row.sku,
      product: row.product_name,
      movement_type: String(row.movement_type || '').replace(/_/g, ' ').toUpperCase(),
      qty_change: row.qty_change > 0 ? `+${row.qty_change}` : String(row.qty_change),
      reference: row.reference_code || '-',
      remarks: row.remarks || '-',
      by: row.created_by_name || 'System'
    }));
    downloadCSV(`stock_movement_ledger${movementType ? `_${movementType}` : ''}.csv`, rows);
  };

  const handleExportPDF = () => {
    if (!ledger.length) return;
    downloadPDF({
      title: 'SK Gro Drill — Stock Movement Ledger',
      subtitle: `Filter: ${movementType ? movementType.replace(/_/g, ' ').toUpperCase() : 'ALL'} • Records: ${ledger.length} • Generated: ${formatDateTime(new Date().toISOString())}`,
      columns: ['S.No', 'Date', 'Location', 'SKU', 'Product', 'Movement', 'Qty', 'Reference', 'Remarks', 'By'],
      rows: ledger.map((row, idx) => [
        idx + 1,
        formatDate(row.created_at),
        row.location_name,
        row.sku,
        row.product_name,
        String(row.movement_type || '').replace(/_/g, ' ').toUpperCase(),
        row.qty_change > 0 ? `+${row.qty_change}` : String(row.qty_change),
        row.reference_code || '-',
        row.remarks || '-',
        row.created_by_name || 'System'
      ]),
      filename: `stock_movement_ledger${movementType ? `_${movementType}` : ''}.pdf`
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-600" />
            Stock Movement Ledger
          </h1>
          <p className="text-xs text-slate-500">Every PO receipt, export dispatch, transfer receipt, and manual adjustment.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!ledger.length}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={!ledger.length}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
          <select
            value={movementType}
            onChange={(e) => setMovementType(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Movement Types</option>
            <option value="po_receipt">PO Receipt</option>
            <option value="transfer_out">Transfer Out</option>
            <option value="transfer_in">Transfer In</option>
            <option value="adjustment">Manual Adjustment</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">S.No</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Movement</th>
                <th className="px-4 py-3 text-center">Qty Change</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Remarks</th>
                <th className="px-4 py-3">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledger.map((row, idx) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(row.created_at)}</td>
                  <td className="px-4 py-3 font-semibold">{row.location_name}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{row.product_name}</div>
                    <div className="text-[11px] text-slate-400">{row.sku}</div>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={row.movement_type} /></td>
                  <td className={`px-4 py-3 text-center font-bold ${row.qty_change > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {row.qty_change > 0 ? `+${row.qty_change}` : row.qty_change}
                  </td>
                  <td className="px-4 py-3 font-mono text-blue-700">{row.reference_code || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{row.remarks || '—'}</td>
                  <td className="px-4 py-3 text-slate-500">{row.created_by_name || 'System'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
