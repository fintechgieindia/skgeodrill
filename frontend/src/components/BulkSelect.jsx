import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';

/**
 * Reusable multi-row selection + sequential/batched bulk delete state hook.
 */
export function useBulkSelect(items = [], options = {}) {
  const { getId = (item) => item?.id, isSelectable = () => true } = options;
  const [selectedSet, setSelectedSet] = useState(() => new Set());
  const [deleting, setDeleting] = useState(false);

  const selectableItems = useMemo(
    () => (Array.isArray(items) ? items.filter((it) => it && isSelectable(it)) : []),
    [items, isSelectable]
  );

  const selectableIds = useMemo(
    () => selectableItems.map((it) => getId(it)).filter((id) => id !== undefined && id !== null),
    [selectableItems, getId]
  );

  // Drop IDs that are no longer present/selectable when list filters or reloads
  useEffect(() => {
    const valid = new Set(selectableIds);
    setSelectedSet((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [selectableIds]);

  const selectedIds = useMemo(
    () => selectableIds.filter((id) => selectedSet.has(id)),
    [selectableIds, selectedSet]
  );

  const selectedCount = selectedIds.length;
  const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length;
  const someSelected = selectedCount > 0 && !allSelected;

  const isSelected = (itemOrId) => {
    const id = itemOrId && typeof itemOrId === 'object' ? getId(itemOrId) : itemOrId;
    return selectedSet.has(id);
  };

  const toggleOne = (itemOrId) => {
    const id = itemOrId && typeof itemOrId === 'object' ? getId(itemOrId) : itemOrId;
    if (!selectableIds.includes(id)) return;
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedSet((prev) => {
      if (selectableIds.length > 0 && prev.size === selectableIds.length) {
        return new Set();
      }
      return new Set(selectableIds);
    });
  };

  const clearSelection = () => setSelectedSet(new Set());

  const runBulkDelete = async ({ deleteOne, itemLabel = 'item', onAfter, confirmText }) => {
    if (!selectedIds.length || deleting) return;
    const msg =
      confirmText ||
      `Delete ${selectedIds.length} selected ${itemLabel}${selectedIds.length > 1 ? 's' : ''}?`;
    if (!confirm(msg)) return;

    setDeleting(true);
    let succeeded = 0;
    const errors = [];

    try {
      for (const id of selectedIds) {
        try {
          await deleteOne(id);
          succeeded += 1;
        } catch (err) {
          errors.push(err?.response?.data?.message || err?.message || `ID ${id} failed`);
        }
      }
      clearSelection();
      if (onAfter) await onAfter();

      if (errors.length > 0) {
        const preview = [...new Set(errors)].slice(0, 3).join('\n');
        alert(`Deleted ${succeeded} ${itemLabel}(s). ${errors.length} could not be deleted:\n${preview}`);
      }
    } finally {
      setDeleting(false);
    }
  };

  return {
    selectedIds,
    selectedCount,
    selectableIds,
    allSelected,
    someSelected,
    isSelected,
    toggleOne,
    toggleAll,
    clearSelection,
    deleting,
    runBulkDelete
  };
}

/**
 * Toolbar shown above/near list tables or cards when items are selected (or for card-list Select All).
 */
export function BulkActionBar({
  selectedCount,
  totalSelectable = 0,
  allSelected = false,
  onToggleAll,
  onClear,
  onDelete,
  deleting = false,
  itemLabel = 'item',
  showSelectAllBar = false
}) {
  if (selectedCount === 0 && (!showSelectAllBar || totalSelectable === 0)) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs transition-colors ${
        selectedCount > 0
          ? 'bg-rose-50 border-rose-200 text-rose-900'
          : 'bg-white border-slate-200 text-slate-700'
      }`}
    >
      <div className="flex items-center gap-3">
        {onToggleAll && totalSelectable > 0 && (
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={onToggleAll}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Select All ({totalSelectable})</span>
          </label>
        )}
        {selectedCount > 0 && (
          <span className="font-bold text-rose-800">
            {selectedCount} {itemLabel}
            {selectedCount > 1 ? 's' : ''} selected
          </span>
        )}
      </div>

      {selectedCount > 0 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onClear}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" /> Clear
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {deleting ? 'Deleting...' : `Delete Selected (${selectedCount})`}
          </button>
        </div>
      )}
    </div>
  );
}
