import React from 'react';

const STATUS_STYLES = {
  // PO & Transfer statuses
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  ordered: 'bg-blue-50 text-blue-700 border-blue-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  pending_approval: 'bg-amber-50 text-amber-700 border-amber-200',
  in_transit: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  partially_received: 'bg-orange-50 text-orange-700 border-orange-200',
  received: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  received_with_discrepancy: 'bg-rose-50 text-rose-700 border-rose-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  fulfilled: 'bg-teal-50 text-teal-700 border-teal-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
  // Vehicle statuses
  in_stock: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  deployed_mining: 'bg-purple-50 text-purple-700 border-purple-200',
  maintenance: 'bg-amber-50 text-amber-700 border-amber-200',
  damaged: 'bg-rose-50 text-rose-700 border-rose-200',
  // Stock ledger movement types
  po_receipt: 'bg-blue-50 text-blue-700 border-blue-200',
  transfer_in: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  transfer_out: 'bg-amber-50 text-amber-800 border-amber-200',
  adjustment: 'bg-purple-50 text-purple-700 border-purple-200',
  // Priority / category
  urgent: 'bg-rose-50 text-rose-700 border-rose-200',
  normal: 'bg-slate-100 text-slate-700 border-slate-200',
  vehicle: 'bg-blue-50 text-blue-700 border-blue-200',
  part: 'bg-cyan-50 text-cyan-700 border-cyan-200'
};

export default function StatusBadge({ status, label }) {
  const key = String(status || '').toLowerCase();
  const cls = STATUS_STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  const text = label || String(status || 'unknown').replace(/_/g, ' ');
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize ${cls}`}>
      {text}
    </span>
  );
}
