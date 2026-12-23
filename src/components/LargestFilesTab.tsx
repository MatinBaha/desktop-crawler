import { useMemo, useState } from 'react';
import type { CategoryId, FileEntry, ScanResult } from '../types';
import {
  formatBytes,
  formatRelativeDate,
  shortenMiddle,
} from '../utils/format';
import type { PendingDeleteItem } from './ConfirmDeleteModal';
import {
  IconCopy,
  IconExternal,
  IconSearch,
  IconShield,
  IconTrash,
} from './Icons';

interface LargestFilesTabProps {
  scan: ScanResult;
  initialCategory: CategoryId | 'all';
  onCategoryChange: (cat: CategoryId | 'all') => void;
  onRequestDelete: (items: PendingDeleteItem[]) => void;
  onReveal: (targetPath: string) => void;
  onOpen: (targetPath: string) => void;
  onCopy: (targetPath: string) => void;
}

const MIN_SIZES = [
  { label: 'Any size', bytes: 0 },
  { label: '≥ 50 MB', bytes: 50 * 1024 * 1024 },
  { label: '≥ 250 MB', bytes: 250 * 1024 * 1024 },
  { label: '≥ 1 GB', bytes: 1024 * 1024 * 1024 },
];

export function LargestFilesTab({
  scan,
  initialCategory,
  onCategoryChange,
  onRequestDelete,
  onReveal,
  onOpen,
  onCopy,
}: LargestFilesTabProps) {
  const [query, setQuery] = useState('');
  const [minBytes, setMinBytes] = useState(0);
  const [staleOnly, setStaleOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'size' | 'mtimeMs' | 'name'>('size');
  const [selected, setSelected] = useState<Map<string, FileEntry>>(
    () => new Map()
  );

  const catColor = useMemo(() => {
    const map = new Map<CategoryId, { color: string; label: string }>();
    for (const c of scan.categories) {
      map.set(c.id, { color: c.color, label: c.label });
    }
    return map;
  }, [scan.categories]);

  const filtered = useMemo(() => {
    const source = staleOnly ? scan.staleLargeFiles : scan.largestFiles;
    const q = query.trim().toLowerCase();
    const list = source.filter((f) => {
      if (initialCategory !== 'all' && f.category !== initialCategory) return false;
      if (f.size < minBytes) return false;
      if (q && !f.path.toLowerCase().includes(q) && !f.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'mtimeMs') return a.mtimeMs - b.mtimeMs;
      return b.size - a.size;
    });
  }, [scan.largestFiles, scan.staleLargeFiles, staleOnly, initialCategory, minBytes, query, sortBy]);

  const totalShownBytes = useMemo(
    () => filtered.reduce((s, f) => s + f.size, 0),
    [filtered]
  );

  const selectedBytes = useMemo(() => {
    let sum = 0;
    selected.forEach((f) => {
      sum += f.size;
    });
    return sum;
  }, [selected]);

  function toggleSelect(file: FileEntry): void {
    if (file.isProtected) return;
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(file.path)) next.delete(file.path);
      else next.set(file.path, file);
      return next;
    });
  }

  function handleBulkDelete(): void {
    const items: PendingDeleteItem[] = [];
    selected.forEach((f) => {
      items.push({ path: f.path, isDir: false, size: f.size, name: f.name });
    });
    if (items.length > 0) {
      onRequestDelete(items);
      setSelected(new Map());
    }
  }

  return (
    <div className="tab-stack">
      <section className="panel toolbar-panel">
        <div className="filter-bar">
          <div className="search-input-wrap">
            <IconSearch size={14} />
            <input
              type="text"
              placeholder="Search by file name or path…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select
            className="select"
            value={initialCategory}
            onChange={(e) =>
              onCategoryChange(e.target.value as CategoryId | 'all')
            }
          >
            <option value="all">All file types</option>
            {scan.categories
              .filter((c) => c.size > 0)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({formatBytes(c.size)})
                </option>
              ))}
          </select>

          <select
            className="select"
            value={minBytes}
            onChange={(e) => setMinBytes(Number(e.target.value))}
          >
            {MIN_SIZES.map((s) => (
              <option key={s.bytes} value={s.bytes}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'size' | 'mtimeMs' | 'name')
            }
          >
            <option value="size">Sort: Largest first</option>
            <option value="mtimeMs">Sort: Oldest first</option>
            <option value="name">Sort: Name A–Z</option>
          </select>

          <label className="toggle-chip">
            <input
              type="checkbox"
              checked={staleOnly}
              onChange={(e) => setStaleOnly(e.target.checked)}
            />
            <span>Old &amp; large (90d+)</span>
          </label>
        </div>

        <div className="filter-meta muted">
          Showing <strong>{filtered.length}</strong> files totaling{' '}
          <strong className="mono">{formatBytes(totalShownBytes)}</strong>
          {staleOnly
            ? ' (non-system files ≥ 50 MB untouched for 90+ days)'
            : ' (top largest files discovered in scan)'}
        </div>
      </section>

      <section className="panel table-panel">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th className="col-check" />
                <th>File &amp; Full Path</th>
                <th className="col-cat">Type</th>
                <th className="col-size">Size</th>
                <th className="col-date">Modified</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-empty">
                    No files match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((file) => {
                  const meta = catColor.get(file.category);
                  const isChecked = selected.has(file.path);
                  return (
                    <tr
                      key={file.path}
                      className={isChecked ? 'is-selected' : undefined}
                    >
                      <td className="col-check">
                        {file.isProtected ? (
                          <span
                            className="protected-mark"
                            title={file.protectedReason || 'Protected system file'}
                          >
                            <IconShield size={13} />
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelect(file)}
                            aria-label={`Select ${file.name}`}
                          />
                        )}
                      </td>
                      <td className="col-name">
                        <button
                          type="button"
                          className="file-cell-btn"
                          onClick={() => onOpen(file.path)}
                          title={file.path}
                        >
                          <span className="file-cell-name truncate">
                            {file.name}
                          </span>
                          <span className="file-cell-path truncate">
                            {shortenMiddle(file.path, 78)}
                          </span>
                        </button>
                      </td>
                      <td className="col-cat">
                        <span className="cat-pill">
                          <span
                            className="dot"
                            style={{ backgroundColor: meta?.color || '#64748b' }}
                          />
                          {meta?.label || 'Other'}
                        </span>
                      </td>
                      <td className="col-size mono">{formatBytes(file.size)}</td>
                      <td className="col-date muted">
                        {formatRelativeDate(file.mtimeMs)}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-icon"
                            title="Show in Explorer"
                            onClick={() => onReveal(file.path)}
                          >
                            <IconExternal size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            title="Copy full path"
                            onClick={() => onCopy(file.path)}
                          >
                            <IconCopy size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon is-danger"
                            disabled={Boolean(file.isProtected)}
                            title={
                              file.isProtected
                                ? file.protectedReason || 'Protected'
                                : 'Move to Recycle Bin'
                            }
                            onClick={() =>
                              onRequestDelete([
                                {
                                  path: file.path,
                                  isDir: false,
                                  size: file.size,
                                  name: file.name,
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
