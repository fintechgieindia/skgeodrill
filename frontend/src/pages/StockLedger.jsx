import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Boxes, FileSpreadsheet, FileText, History, Layers, Search, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { downloadCSV, downloadPDF, formatDate, formatDateTime } from '../utils/format';

export default function StockLedger() {
  const { isWarehouseManager } = useAuth();
  const [ledger, setLedger] = useState([]);
  const [stockRows, setStockRows] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [movementType, setMovementType] = useState('');
  const [locationId, setLocationId] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isWarehouseManager) {
      api.get('/settings/locations', { params: { active_only: 'true' } })
        .then((res) => setLocations(res.data.locations || []))
        .catch(() => {});
    }
  }, [isWarehouseManager]);

  useEffect(() => {
    setLoading(true);
    const locParam = !isWarehouseManager && locationId ? locationId : undefined;
    Promise.all([
      api.get('/inventory/ledger', {
        params: {
          movement_type: movementType || undefined,
          location_id: locParam
        }
      }),
      api.get('/inventory/stock', {
        params: {
          location_id: locParam
        }
      })
    ])
      .then(([ledRes, stkRes]) => {
        setLedger(ledRes.data.ledger || []);
        setStockRows(stkRes.data.stock || []);
      })
      .finally(() => setLoading(false));
  }, [movementType, locationId, isWarehouseManager]);

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ledger;
    return ledger.filter((row) =>
      [
        row.product_name,
        row.sku,
        row.location_name,
        row.source_name,
        row.destination_name,
        row.reference_code,
        row.remarks,
        row.created_by_name
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [ledger, search]);

  const summary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const r of filteredLedger) {
      const q = Number(r.qty_change || 0);
      if (q > 0) totalIn += q;
      if (q < 0) totalOut += Math.abs(q);
    }
    const q = search.trim().toLowerCase();
    const matchingStock = q
      ? stockRows.filter((s) =>
          [s.product_name, s.sku, s.location_name]
            .filter(Boolean)
            .some((val) => String(val).toLowerCase().includes(q))
        )
      : stockRows;
    const presentStock = matchingStock.reduce((sum, s) => sum + Number(s.available_qty || 0), 0);
    return { count: filteredLedger.length, totalIn, totalOut, presentStock };
  }, [filteredLedger, stockRows, search]);

  const formatRoute = (row) => (
    row.source_name && row.destination_name
      ? `${row.source_name} → ${row.destination_name}`
      : row.location_name || '-'
  );

  const handleExportCSV = () => {
    if (!filteredLedger.length) return;
    const rows = filteredLedger.map((row, idx) => ({
      s_no: idx + 1,
      date: formatDateTime(row.created_at),
      location: row.location_name,
      source_to_destination: formatRoute(row),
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
    if (!filteredLedger.length) return;
    downloadPDF({
      title: 'SK Gro Drill — Stock Movement Ledger',
      subtitle: `Filter: ${movementType ? movementType.replace(/_/g, ' ').toUpperCase() : 'ALL'} • Records: ${filteredLedger.length} • Generated: ${formatDateTime(new Date().toISOString())}`,
      columns: ['S.No', 'Date', 'Location', 'Source -> Destination', 'SKU', 'Product', 'Movement', 'Qty', 'Reference', 'Remarks', 'By'],
      rows: filteredLedger.map((row, idx) => [
        idx + 1,
        formatDate(row.created_at),
        row.location_name,
        row.source_name && row.destination_name ? `${row.source_name} -> ${row.destination_name}` : row.location_name || '-',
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

  const hasFilters = !!(movementType || locationId || search);

  return (
    <div className="space-y-5">
      {/* Header & Export Actions */}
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
            disabled={!filteredLedger.length}
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={!filteredLedger.length}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-blue-200 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Present Stock (On Hand)</div>
            <div className="text-lg font-bold text-blue-700 mt-0.5">{summary.presentStock}</div>
          </div>
          <div className="p-2 rounded-lg bg-blue-50 text-blue-600"><Boxes className="w-4 h-4" /></div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Total Added (+)</div>
            <div className="text-lg font-bold text-emerald-700 mt-0.5">+{summary.totalIn}</div>
          </div>
          <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600"><ArrowDownLeft className="w-4 h-4" /></div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Total Reduced (-)</div>
            <div className="text-lg font-bold text-rose-600 mt-0.5">-{summary.totalOut}</div>
          </div>
          <div className="p-2 rounded-lg bg-rose-50 text-rose-600"><ArrowUpRight className="w-4 h-4" /></div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Total Movements</div>
            <div className="text-lg font-bold text-slate-900 mt-0.5">{summary.count}</div>
          </div>
          <div className="p-2 rounded-lg bg-slate-100 text-slate-600"><Layers className="w-4 h-4" /></div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SKU, product, source/destination, ref..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        {!isWarehouseManager && (
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Locations</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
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
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setLocationId(''); setMovementType(''); }}
            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg"
          >
            <X className="w-3.5 h-3.5" /> Reset
          </button>
        )}
      </div>

      {/* Ledger Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-center w-14">S.No</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Source → Destination</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Movement</th>
                <th className="px-4 py-3 text-center">Qty Change</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Remarks</th>
                <th className="px-4 py-3">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={10} className="p-8 text-center text-slate-500">Loading stock movements...</td></tr>
              ) : filteredLedger.length === 0 ? (
                <tr><td colSpan={10} className="p-8 text-center text-slate-500">No stock movements found matching filters.</td></tr>
              ) : (
                filteredLedger.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 text-center font-semibold text-slate-400">{idx + 1}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      <div className="font-medium text-slate-800">{formatDate(row.created_at)}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">{row.location_name}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.source_name && row.destination_name ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-[11px]">
                          <span className="font-medium text-slate-600">{row.source_name}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="font-bold text-slate-900">{row.destination_name}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{row.product_name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{row.sku}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap"><StatusBadge status={row.movement_type} /></td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        row.qty_change > 0
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}>
                        {row.qty_change > 0 ? `+${row.qty_change}` : row.qty_change}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.reference_code ? (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-semibold text-[11px]">
                          {row.reference_code}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">{row.remarks || '—'}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{row.created_by_name || 'System'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
