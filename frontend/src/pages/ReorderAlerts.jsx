import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ShoppingCart, ClipboardList } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

export default function ReorderAlerts() {
  const { isWarehouseManager } = useAuth();
  const [alerts, setAlerts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [models, setModels] = useState([]);
  const [filters, setFilters] = useState({ location_id: '', category: '', vehicle_model: '' });
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try {
      const [alRes, locRes, prodRes, catRes] = await Promise.all([
        api.get('/dashboard/reorder-alerts', { params: filters }),
        api.get('/settings/locations', { params: { active_only: 'true' } }),
        api.get('/products'),
        api.get('/products/categories')
      ]);
      setAlerts(alRes.data.alerts || []);
      setLocations(locRes.data.locations || []);
      setCategories(catRes.data.categories || []);
      setModels([...new Set((prodRes.data.products || []).map((p) => p.vehicle_model).filter(Boolean))]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filters]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-500" />
            {isWarehouseManager ? 'Low Stock Alerts (My Warehouse)' : 'What Needs to Buy (Reorder & Demand Alerts)'}
          </h1>
          <p className="text-xs text-slate-500">
            Calculates deficit against Minimum Stock Levels + Pending Warehouse Indents, minus stock already on PO / In-Transit.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isWarehouseManager ? (
            <button
              type="button"
              onClick={() => navigate('/purchase-orders')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <ShoppingCart className="w-4 h-4" /> Create Supplier PO
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/stock-requests')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <ClipboardList className="w-4 h-4" /> Request Stock from India
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {!isWarehouseManager && (
          <select
            value={filters.location_id}
            onChange={(e) => setFilters((f) => ({ ...f, location_id: e.target.value }))}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          >
            <option value="">All Locations</option>
            {locations.filter((l) => l.type !== 'mining_area').map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        )}
        <select
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        >
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        <select
          value={filters.vehicle_model}
          onChange={(e) => setFilters((f) => ({ ...f, vehicle_model: e.target.value }))}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        >
          <option value="">All Vehicle Models</option>
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Product / SKU</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-center">Available</th>
                <th className="px-4 py-3 text-center">In-Transit</th>
                <th className="px-4 py-3 text-center">On Supplier PO</th>
                <th className="px-4 py-3 text-center">Pending Demand</th>
                <th className="px-4 py-3 text-center">Min Stock</th>
                <th className="px-4 py-3 text-center">{isWarehouseManager ? 'Shortfall Qty' : 'Suggested Buy'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">Loading alerts...</td></tr>
              ) : alerts.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">No low-stock or reorder alerts found.</td></tr>
              ) : (
                alerts.map((a) => (
                  <tr key={`${a.location_id}-${a.product_id}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-800">{a.location_name}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{a.product_name}</div>
                      <div className="text-[11px] text-slate-400">{a.sku}</div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={a.category} /></td>
                    <td className="px-4 py-3 text-center font-bold text-rose-600">{a.available_qty}</td>
                    <td className="px-4 py-3 text-center text-indigo-600">{a.in_transit_qty}</td>
                    <td className="px-4 py-3 text-center text-blue-600">{a.on_order_qty}</td>
                    <td className="px-4 py-3 text-center text-amber-600">{a.pending_demand_qty}</td>
                    <td className="px-4 py-3 text-center font-medium">{a.min_stock_level}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-bold border border-rose-200">
                        +{a.suggested_buy_qty || Math.max(1, a.min_stock_level - a.available_qty)} {a.unit}
                      </span>
                    </td>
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
