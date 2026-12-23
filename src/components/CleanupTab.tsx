import { useMemo, useState } from 'react';
import type { CleanupItem, ScanResult } from '../types';
import {
  formatBytes,
  formatNumber,
  formatRelativeDate,
  shortenMiddle,
} from '../utils/format';
import type { PendingDeleteItem } from './ConfirmDeleteModal';
import {
  IconCopy,
  IconExternal,
  IconFolder,
  IconFile,
  IconSparkle,
  IconTrash,
} from './Icons';

interface CleanupTabProps {
  scan: ScanResult;
  onRequestDelete: (items: PendingDeleteItem[]) => void;
  onReveal: (targetPath: string) => void;
  onCopy: (targetPath: string) => void;
}

export function CleanupTab({
  scan,
  onRequestDelete,
  onReveal,
  onCopy,
}: CleanupTabProps) {
  const [selected, setSelected] = useState<Map<string, CleanupItem>>(
    () => new Map()
  );
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(scan.cleanupGroups.slice(0, 2).map((g) => g.id))
  );

  const selectedBytes = useMemo(() => {
    let sum = 0;
    selected.forEach((it) => {
      sum += it.size;
    });
    return sum;
  }, [selected]);

  function toggleExpand(groupId: string): void {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  function toggleItem(item: CleanupItem): void {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(item.path)) next.delete(item.path);
      else next.set(item.path, item);
      return next;
    });
  }

  function selectAllInGroup(items: CleanupItem[]): void {
    setSelected((prev) => {
      const next = new Map(prev);
      const allSelected = items.every((i) => next.has(i.path));
      if (allSelected) {
        items.forEach((i) => next.delete(i.path));
      } else {
        items.forEach((i) => next.set(i.path, i));
      }
      return next;
    });
  }

  function selectAllSafe(): void {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const g of scan.cleanupGroups) {
        if (g.safety === 'safe') {
          for (const it of g.items) next.set(it.path, it);
        }
      }
      return next;
    });
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const g of scan.cleanupGroups) {
        if (g.safety === 'safe') next.add(g.id);
      }
      return next;
    });
  }

  function handleCleanSelected(): void {
    const items: PendingDeleteItem[] = [];
    selected.forEach((it) => {
      items.push({
        path: it.path,
        isDir: it.isDir,
        size: it.size,
        name: it.name,
      });
    });
    if (items.length > 0) {
      onRequestDelete(items);
      setSelected(new Map());
    }
  }

  if (scan.cleanupGroups.length === 0) {
    return (
      <div className="panel empty-panel">
        <IconSparkle size={22} />
        <h3>No obvious clutter detected</h3>
        <p className="muted">
          This folder does not contain large temp folders, browser caches, package caches, or old
          installers. Check the Browse or Largest Files tabs to inspect individual items.
        </p>
      </div>
    );
  }

  return (
    <div className="tab-stack">
      <section className="insight-banner">
        <div className="insight-copy">
          <div className="insight-headline">
            <span className="mono text-safe">
              {formatBytes(scan.reclaimableSafeBytes)}
            </span>{' '}
            safe to clear ·{' '}
            <span className="mono text-review">
              {formatBytes(scan.reclaimableReviewBytes)}
            </span>{' '}
            worth reviewing
          </div>
          <p className="insight-sub">
            Items are moved to your Recycle Bin by default so you can restore anything if needed.
          </p>
        </div>
        {scan.reclaimableSafeBytes > 0 ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={selectAllSafe}
          >
            Select All Safe Items
          </button>
        ) : null}
      </section>

      {scan.cleanupGroups.map((group) => {
        const isOpen = expanded.has(group.id);
        const allSelected =
          group.items.length > 0 &&
          group.items.every((it) => selected.has(it.path));
        return (
          <section key={group.id} className="panel cleanup-card">
            <div className="cleanup-head">
              <button
                type="button"
                className="cleanup-toggle"
                onClick={() => toggleExpand(group.id)}
              >
                <div className="cleanup-title-row">
                  <span
                    className={`safety-badge ${group.safety === 'safe' ? 'is-safe' : 'is-review'}`}
                  >
                    {group.safety === 'safe' ? 'Safe to clear' : 'Review first'}
                  </span>
                  <h3>{group.title}</h3>
                  <span className="muted">
                    ({formatNumber(group.itemCount)}{' '}
                    {group.itemCount === 1 ? 'item' : 'items'})
                  </span>
                </div>
                <p className="cleanup-desc">{group.description}</p>
                <p className="cleanup-tip">{group.tip}</p>
              </button>
              <div className="cleanup-right">
                <span className="cleanup-total mono">
                  {formatBytes(group.totalSize)}
                </span>
                <div className="cleanup-btn-row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => selectAllInGroup(group.items)}
                  >
                    {allSelected ? 'Deselect' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => toggleExpand(group.id)}
                  >
                    {isOpen ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>

            {isOpen ? (
              <div className="cleanup-items">
                {group.items.map((item) => {
                  const isChecked = selected.has(item.path);
                  return (
                    <div
                      key={item.path}
                      className={`cleanup-item ${isChecked ? 'is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleItem(item)}
                        aria-label={`Select ${item.name}`}
                      />
                      <span className={`entry-icon ${item.isDir ? 'is-folder' : ''}`}>
                        {item.isDir ? <IconFolder size={15} /> : <IconFile size={15} />}
                      </span>
                      <div className="cleanup-item-info">
                        <div className="cleanup-item-name truncate">
                          {item.name}
                        </div>
                        <div
                          className="cleanup-item-path truncate"
                          title={item.path}
                        >
                          {shortenMiddle(item.path, 78)} · {item.reason}
                        </div>
                      </div>
                      <span className="cleanup-item-date muted">
                        {formatRelativeDate(item.mtimeMs)}
                      </span>
                      <span className="cleanup-item-size mono">
                        {formatBytes(item.size)}
                      </span>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-icon"
                          title="Show in Explorer"
                          onClick={() => onReveal(item.path)}
                        >
                          <IconExternal size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          title="Copy path"
                          onClick={() => onCopy(item.path)}
                        >
                          <IconCopy size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon is-danger"
                          title="Move to Recycle Bin"
                          onClick={() =>
                            onRequestDelete([
                              {
                                path: item.path,
                                isDir: item.isDir,
                                size: item.size,
                                name: item.name,
                              },
                            ])
                          }
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}

      {selected.size > 0 ? (
        <div className="selection-bar">
          <div>
            <strong>{selected.size}</strong> selected ·{' '}
            <span className="mono">{formatBytes(selectedBytes)}</span> ready to clean up
          </div>
          <div className="selection-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSelected(new Map())}
            >
              Clear selection
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleCleanSelected}
            >
              <IconTrash size={14} />
              Clean Up ({formatBytes(selectedBytes)})
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
