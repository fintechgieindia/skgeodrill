import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck, Package, Ship, AlertTriangle, ShoppingCart, IndianRupee,
  Filter, RefreshCw, ArrowRight, Pickaxe, Warehouse
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { formatINR, formatDate, formatCurrency } from '../utils/format';

export default function Dashboard() {
  const { isWarehouseManager, user, company, refreshBadges } = useAuth();
  const [locations, setLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [models, setModels] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    location_id: '',
    category: '',
    vehicle_model: '',
    start_date: '',
    end_date: ''
  });

  const loadLocations = async () => {
    try {
      const [locRes, prodRes, catRes] = await Promise.all([
        api.get('/settings/locations', { params: { active_only: 'true' } }),
        api.get('/products'),
        api.get('/products/categories')
      ]);
      setLocations(locRes.data.locations || []);
      setCategories(catRes.data.categories || []);
      const uniqueModels = [...new Set((prodRes.data.products || []).map((p) => p.vehicle_model).filter(Boolean))];
      setModels(uniqueModels);
    } catch {
      // ignore
    }
  };

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/dashboard/overview', { params });
      setData(res.data);
      refreshBadges();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocations();
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [filters]);

  const kpis = data?.kpis || {};
  const breakdown = data?.locationBreakdown || [];

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {isWarehouseManager ? `${user?.location_name} Dashboard` : `${company?.company_name || 'SK Geo Drill'} — Global Operations Dashboard`}
            </h1>
            <p className="text-xs text-slate-500">
              {isWarehouseManager
                ? 'Live stock, incoming shipments & local expenses for your assigned warehouse'
                : 'Real-time visibility across India Hub, 5 Export Warehouses, Mining Areas, Supplier POs & Expenses'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!isWarehouseManager && (
              <Link
                to="/settings/locations"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Warehouse className="w-3.5 h-3.5" />
                Manage Warehouses
              </Link>
            )}
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Multi-Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100">
          {!isWarehouseManager && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Location</label>
              <select
                value={filters.location_id}
                onChange={(e) => setFilters((f) => ({ ...f, location_id: e.target.value }))}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Locations (India + 5 WH + Mining)</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Category</label>
            <select
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Vehicle Model</label>
            <select
              value={filters.vehicle_model}
              onChange={(e) => setFilters((f) => ({ ...f, vehicle_model: e.target.value }))}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Models</option>
              {models.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Expense From</label>
            <input
              type="date"
              value={filters.start_date}
              onChange={(e) => setFilters((f) => ({ ...f, start_date: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Expense To</label>
              <input
                type="date"
                value={filters.end_date}
                onChange={(e) => setFilters((f) => ({ ...f, end_date: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => setFilters({ location_id: '', category: '', vehicle_model: '', start_date: '', end_date: '' })}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg"
              title="Reset Filters"
            >
              <Filter className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Vehicles in Stock</span>
            <div className="p-2 rounded-lg bg-blue-50 text-blue-600"><Truck className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{Number(kpis.total_vehicles || 0)}</div>
          <div className="text-xs text-slate-500 mt-1">
            Parts in stock: <span className="font-semibold text-slate-700">{Number(kpis.total_parts || 0)}</span> units
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">In-Transit Shipments</span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600"><Ship className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{Number(kpis.in_transit_shipments_count || 0)}</div>
          <div className="text-xs text-slate-500 mt-1">
            Units in transit: <span className="font-semibold text-indigo-600">{Number(kpis.total_in_transit_units || 0)}</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              {isWarehouseManager ? 'Low Stock Alerts' : 'What Needs to Buy'}
            </span>
            <div className="p-2 rounded-lg bg-rose-50 text-rose-600"><AlertTriangle className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-rose-600 mt-2">{Number(kpis.low_stock_alerts_count || 0)}</div>
          <Link to="/reorder-alerts" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline mt-1">
            View Reorder List <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Tracked Expenses (INR)</span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600"><IndianRupee className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{formatINR(kpis.total_expense_inr)}</div>
          <div className="text-xs text-slate-500 mt-1">
            Export/Transfer: <span className="font-semibold text-slate-700">{formatINR(kpis.export_transfer_expense_inr)}</span>
          </div>
        </div>
      </div>

      {/* Location-wise Stock Matrix + Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Warehouse & Site Stock Matrix</h2>
            </div>
            <Link to="/inventory" className="text-xs font-semibold text-blue-600 hover:underline">Full Inventory →</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-center">Core 200</th>
                  <th className="px-4 py-3 text-center">Core 1200</th>
                  <th className="px-4 py-3 text-center">All Vehicles</th>
                  <th className="px-4 py-3 text-center">Spare Parts</th>
                  <th className="px-4 py-3 text-center">In-Transit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {breakdown.map((row) => (
                  <tr key={row.location_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {row.location_name}
                      <div className="text-[11px] font-normal text-slate-400">{row.country}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] capitalize">
                        {row.location_type === 'mining_area' && <Pickaxe className="w-3 h-3 text-purple-600" />}
                        {row.location_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-blue-700">{row.core_200_qty}</td>
                    <td className="px-4 py-3 text-center font-semibold text-indigo-700">{row.core_1200_qty}</td>
                    <td className="px-4 py-3 text-center font-bold">{row.vehicles_qty}</td>
                    <td className="px-4 py-3 text-center">{row.parts_qty}</td>
                    <td className="px-4 py-3 text-center">
                      {Number(row.in_transit_qty) > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">{row.in_transit_qty}</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Chart: Stock Distribution */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col">
          <h2 className="text-sm font-bold text-slate-900 mb-1">Stock Distribution by Location</h2>
          <p className="text-xs text-slate-500 mb-4">Vehicles vs. Spare Parts across active sites</p>
          <div className="flex-1 min-h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={breakdown} margin={{ top: 5, right: 10, left: -15, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="location_code" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="vehicles_qty" name="Vehicles" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="parts_qty" name="Parts" fill="#06b6d4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: What Needs to Buy + Active Shipments + Pending Supplier POs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* What Needs to Buy */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <h2 className="text-sm font-bold text-slate-900">
                {isWarehouseManager ? 'Low Stock Alerts (Warehouse Stock)' : 'What Needs to Buy (Low Stock & Demand)'}
              </h2>
            </div>
            <Link to="/reorder-alerts" className="text-xs font-semibold text-blue-600 hover:underline">See All →</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.reorderAlerts || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">All stock levels are healthy.</div>
            ) : (
              data.reorderAlerts.slice(0, 6).map((a) => (
                <div key={`${a.location_id}-${a.product_id}`} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">{a.product_name}</div>
                    <div className="text-[11px] text-slate-500">
                      {a.location_name} • Available: <b>{a.available_qty}</b> / Min: <b>{a.min_stock_level}</b>
                      {a.on_order_qty > 0 && ` • On PO: ${a.on_order_qty}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-bold border border-rose-200">
                      {isWarehouseManager ? 'Need' : 'Buy'} +{a.suggested_buy_qty || Math.max(1, a.min_stock_level - a.available_qty)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Active In-Transit Shipments */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Ship className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">Active In-Transit Exports & Transfers</h2>
            </div>
            <Link to="/transfers/in-transit" className="text-xs font-semibold text-blue-600 hover:underline">Manage →</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.activeTransfers || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No active shipments in transit.</div>
            ) : (
              data.activeTransfers.map((tr) => (
                <div key={tr.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">
                      {tr.transfer_number} <span className="text-slate-400 font-normal">({tr.total_units} units)</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {tr.from_location_name} → {tr.to_location_name} • ETA: {formatDate(tr.expected_arrival_date)}
                    </div>
                  </div>
                  <StatusBadge status={tr.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pending Supplier Purchase Orders (Owner & India Manager only) */}
      {!isWarehouseManager && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Supplier Orders (Ordered / In-Transit to India)</h2>
            </div>
            <Link to="/purchase-orders" className="text-xs font-semibold text-blue-600 hover:underline">Manage POs →</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">PO Number</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3">Order Date</th>
                  <th className="px-4 py-3">Expected</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.pendingPOs || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">No pending supplier orders.</td>
                  </tr>
                ) : (
                  data.pendingPOs.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-blue-700">{po.po_number}</td>
                      <td className="px-4 py-3">{po.supplier_name}</td>
                      <td className="px-4 py-3">{po.destination_name}</td>
                      <td className="px-4 py-3">{formatDate(po.order_date)}</td>
                      <td className="px-4 py-3">{formatDate(po.expected_date)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(po.total_amount, po.currency)}</td>
                      <td className="px-4 py-3"><StatusBadge status={po.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
