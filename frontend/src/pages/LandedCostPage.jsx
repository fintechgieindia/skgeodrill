import React, { useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { formatDate, formatINR } from '../utils/format';

export default function LandedCostPage() {
  const [data, setData] = useState({ shipmentCosts: [], locationTotals: [] });

  useEffect(() => {
    api.get('/expenses/landed-cost').then((res) => setData(res.data));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          Landed Cost Summary
        </h1>
        <p className="text-xs text-slate-500">
          Combines base vehicle/parts cost with export freight, customs & logistics expenses per shipment and location.
        </p>
      </div>

      {/* Location Expense Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.locationTotals.map((loc) => (
          <div key={loc.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 truncate">{loc.name}</div>
            <div className="text-lg font-bold text-slate-900 mt-1">{formatINR(loc.total_expense_inr)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{loc.expense_entries} expense entries</div>
          </div>
        ))}
      </div>

      {/* Shipment Landed Cost Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
          Shipment-by-Shipment Landed Cost Breakdown
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Shipment</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-center">Units</th>
                <th className="px-4 py-3 text-right">Base Product Value</th>
                <th className="px-4 py-3 text-right">Logistics Expenses</th>
                <th className="px-4 py-3 text-right">Total Landed Cost</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.shipmentCosts.map((s) => (
                <tr key={s.transfer_id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-bold text-blue-700 whitespace-nowrap">{s.transfer_number}</td>
                  <td className="px-4 py-3">{s.from_location} → <b>{s.to_location}</b></td>
                  <td className="px-4 py-3">{formatDate(s.dispatch_date)}</td>
                  <td className="px-4 py-3 text-center">{s.total_units}</td>
                  <td className="px-4 py-3 text-right">{formatINR(s.base_product_value_inr)}</td>
                  <td className="px-4 py-3 text-right text-amber-700 font-semibold">{formatINR(s.logistics_expense_inr)}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900">{formatINR(s.total_landed_cost_inr)}</td>
                  <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
