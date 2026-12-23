import { useEffect, useMemo, useState } from 'react';
import type { FolderEntryView, FolderViewResponse } from '../types';
import {
  formatBytes,
  formatNumber,
  formatPercent,
  formatRelativeDate,
  splitBreadcrumbs,
} from '../utils/format';
import type { PendingDeleteItem } from './ConfirmDeleteModal';
import {
  IconArrowUp,
  IconChevronRight,
  IconCopy,
  IconExternal,
  IconFile,
  IconFolder,
  IconSearch,
  IconShield,
  IconTrash,
} from './Icons';

interface BrowseTabProps {
  rootPath: string;
  currentPath: string;
  scanTotalBytes: number;
  refreshToken: number;
  onNavigate: (folderPath: string) => void;
  onRequestDelete: (items: PendingDeleteItem[]) => void;
  onReveal: (targetPath: string) => void;
  onOpen: (targetPath: string) => void;
  onCopy: (targetPath: string) => void;
}

type SortKey = 'size' | 'name' | 'mtimeMs' | 'fileCount';

export function BrowseTab({
  rootPath,
  currentPath,
  scanTotalBytes,
  refreshToken,
  onNavigate,
  onRequestDelete,
  onReveal,
  onOpen,
  onCopy,
}: BrowseTabProps) {
  const [data, setData] = useState<FolderViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterText, setFilterText] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('size');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selected, setSelected] = useState<Map<string, FolderEntryView>>(
    () => new Map()
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelected(new Map());
    window.crawlerAPI
      .getFolderView(currentPath)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentPath, refreshToken]);

  const breadcrumbs = useMemo(
    () => splitBreadcrumbs(currentPath, rootPath),
    [currentPath, rootPath]
  );

  const visibleEntries = useMemo(() => {
    if (!data) return [];
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? data.entries.filter((e) => e.name.toLowerCase().includes(q))
      : data.entries;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'mtimeMs') cmp = a.mtimeMs - b.mtimeMs;
      else if (sortKey === 'fileCount') cmp = a.fileCount - b.fileCount;
      else cmp = a.size - b.size;
      return sortDir === 'desc' ? -cmp : cmp;
    });
  }, [data, filterText, sortKey, sortDir]);

  const maxEntrySize = useMemo(
    () =>
      visibleEntries.reduce((m, e) => (e.size > m ? e.size : m), 1),
    [visibleEntries]
  );

  const selectedBytes = useMemo(() => {
    let sum = 0;
    selected.forEach((v) => {
      sum += v.size;
    });
    return sum;
  }, [selected]);

  function toggleSort(key: SortKey): void {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  }

  function toggleSelect(entry: FolderEntryView): void {
    if (entry.isProtected) return;
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(entry.path)) next.delete(entry.path);
      else next.set(entry.path, entry);
      return next;
    });
  }

  function handleBulkDelete(): void {
    const items: PendingDeleteItem[] = [];
    selected.forEach((e) => {
      items.push({ path: e.path, isDir: e.isDir, size: e.size, name: e.name });
    });
    if (items.length > 0) onRequestDelete(items);
  }

  return (
    <div className="tab-stack">
      <section className="panel toolbar-panel">
        <div className="browse-nav-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!data?.parentPath}
            onClick={() => data?.parentPath && onNavigate(data.parentPath)}
            title="Go up one folder"
          >
            <IconArrowUp size={14} />
            Up
          </button>

          <nav className="breadcrumbs" aria-label="Current path">
            {breadcrumbs.map((crumb, idx) => (
              <span key={crumb.path} className="crumb-wrap">
                {idx > 0 ? (
                  <span className="crumb-sep">
                    <IconChevronRight size={13} />
                  </span>
                ) : null}
                <button
                  type="button"
                  className={`crumb ${idx === breadcrumbs.length - 1 ? 'is-current' : ''}`}
                  onClick={() => onNavigate(crumb.path)}
                  title={crumb.path}
                >
                  {crumb.label}
                </button>
              </span>
            ))}
          </nav>

          <button
            type="button"
            className="btn-icon"
            title="Open this folder in Explorer"
            onClick={() => onReveal(currentPath)}
          >
            <IconExternal size={15} />
          </button>
        </div>

        <div className="filter-bar">
          <div className="search-input-wrap">
            <IconSearch size={14} />
            <input
              type="text"
              placeholder="Filter items in this folder…"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>
          {data ? (
            <div className="filter-meta muted">
              <strong className="mono">{formatBytes(data.totalSize)}</strong> total ·{' '}
              {formatPercent(data.totalSize, scanTotalBytes)} of scan ·{' '}
              {formatNumber(data.entries.length)} items here
              {data.unreadableCount > 0
                ? ` · ${data.unreadableCount} unreadable`
                : ''}
            </div>
          ) : null}
        </div>
      </section>

      <section className="panel table-panel">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th className="col-check" />
                <th>
                  <button
                    type="button"
                    className="sort-btn"
                    onClick={() => toggleSort('name')}
                  >
                    Name {sortKey === 'name' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </button>
                </th>
                <th className="col-size">
                  <button
                    type="button"
                    className="sort-btn right"
                    onClick={() => toggleSort('size')}
                  >
                    Size {sortKey === 'size' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </button>
                </th>
                <th className="col-bar">Share</th>
                <th className="col-count">
                  <button
                    type="button"
                    className="sort-btn right"
                    onClick={() => toggleSort('fileCount')}
                  >
                    Items {sortKey === 'fileCount' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </button>
                </th>
                <th className="col-date">
                  <button
                    type="button"
                    className="sort-btn right"
                    onClick={() => toggleSort('mtimeMs')}
                  >
                    Modified {sortKey === 'mtimeMs' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </button>
                </th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="table-empty">
                    Loading folder contents…
                  </td>
                </tr>
              ) : visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-empty">
                    {filterText ? 'No items match your filter.' : 'This folder is empty.'}
                  </td>
                </tr>
              ) : (
                visibleEntries.map((entry) => {
                  const isChecked = selected.has(entry.path);
                  const pctParent =
                    data && data.totalSize > 0
                      ? (entry.size / data.totalSize) * 100
                      : 0;
                  const barWidth = (entry.size / maxEntrySize) * 100;
                  return (
                    <tr
                      key={entry.path}
                      className={isChecked ? 'is-selected' : undefined}
                    >
                      <td className="col-check">
                        {entry.isProtected ? (
                          <span
                            className="protected-mark"
                            title={entry.protectedReason || 'Protected system path'}
                          >
                            <IconShield size={13} />
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelect(entry)}
                            aria-label={`Select ${entry.name}`}
                          />
                        )}
                      </td>
                      <td className="col-name">
                        {entry.isDir ? (
                          <button
                            type="button"
                            className="row-link"
                            onClick={() => onNavigate(entry.path)}
                          >
                            <span className="entry-icon is-folder">
                              <IconFolder size={15} />
                            </span>
                            <span className="truncate">{entry.name}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="row-link is-file"
                            onClick={() => onOpen(entry.path)}
                            title="Open file"
                          >
                            <span className="entry-icon">
                              <IconFile size={15} />
                            </span>
                            <span className="truncate">{entry.name}</span>
                          </button>
                        )}
                      </td>
                      <td className="col-size mono">{formatBytes(entry.size)}</td>
                      <td className="col-bar">
                        <div className="share-cell">
                          <div className="mini-track sm">
                            <div
                              className={`mini-fill ${entry.isDir ? '' : 'is-file'}`}
                              style={{ width: `${Math.max(entry.size > 0 ? 2 : 0, barWidth)}%` }}
                            />
                          </div>
                          <span className="share-pct mono muted">
                            {pctParent >= 0.1
                              ? `${pctParent.toFixed(pctParent >= 10 ? 0 : 1)}%`
                              : entry.size > 0
                                ? '<0.1%'
                                : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="col-count mono muted">
                        {entry.isDir ? formatNumber(entry.fileCount) : '1 file'}
                      </td>
                      <td className="col-date muted">
                        {formatRelativeDate(entry.mtimeMs)}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-icon"
                            title="Show in Explorer"
                            onClick={() => onReveal(entry.path)}
                          >
                            <IconExternal size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            title="Copy path"
                            onClick={() => onCopy(entry.path)}
                          >
                            <IconCopy size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon is-danger"
                            disabled={entry.isProtected}
                            title={
                              entry.isProtected
                                ? entry.protectedReason || 'Protected'
                                : 'Move to Recycle Bin'
                            }
                            onClick={() =>
                              onRequestDelete([
                                {
                                  path: entry.path,
                                  isDir: entry.isDir,
                                  size: entry.size,
                                  name: entry.name,
                                },
                              ])
                            }
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selected.size > 0 ? (
        <div className="selection-bar">
          <div>
            <strong>{selected.size}</strong> selected ·{' '}
            <span className="mono">{formatBytes(selectedBytes)}</span>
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
              className="btn btn-danger btn-sm"
              onClick={handleBulkDelete}
            >
              <IconTrash size={14} />
              Remove Selected
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
