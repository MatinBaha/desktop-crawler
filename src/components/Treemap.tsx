import { useMemo, useState } from 'react';
import type { TreeFolderSummary } from '../types';
import { formatBytes, formatPercent, layoutTreemap } from '../utils/format';

interface TreemapProps {
  root: TreeFolderSummary;
  onSelectFolder: (folderPath: string) => void;
}

const PALETTE = [
  '#3b82f6',
  '#2563eb',
  '#0ea5e9',
  '#14b8a6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#a855f7',
  '#6366f1',
  '#ec4899',
  '#64748b',
];

export function Treemap({ root, onSelectFolder }: TreemapProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const rects = useMemo(() => {
    const children = root.children
      .filter((c) => c.size > 0)
      .slice(0, 14);
    const items = children.map((c, idx) => ({
      id: c.path,
      label: c.name,
      path: c.path,
      size: c.size,
      color: PALETTE[idx % PALETTE.length],
      subtitle: `${c.fileCount.toLocaleString('en-US')} files`,
    }));

    const covered = items.reduce((s, it) => s + it.size, 0);
    const remainder = root.size - covered;
    if (remainder > root.size * 0.015) {
      items.push({
        id: '__other__',
        label: 'Direct files & smaller folders',
        path: root.path,
        size: remainder,
        color: '#334155',
        subtitle: 'Click to browse root',
      });
    }

    return layoutTreemap(items);
  }, [root]);

  const hovered = rects.find((r) => r.id === hoveredId) ?? null;

  if (rects.length === 0) {
    return (
      <div className="empty-inline">
        No folder size blocks to visualize here.
      </div>
    );
  }

  return (
    <div className="treemap-wrap">
      <div className="treemap-canvas">
        {rects.map((rect) => {
          const isLarge = rect.w >= 12 && rect.h >= 16;
          const isMedium = rect.w >= 7 && rect.h >= 12;
          const isHovered = hoveredId === rect.id;
          return (
            <button
              key={rect.id}
              type="button"
              className={`treemap-tile ${isHovered ? 'is-hovered' : ''}`}
              style={{
                left: `${rect.x}%`,
                top: `${rect.y}%`,
                width: `${rect.w}%`,
                height: `${rect.h}%`,
                backgroundColor: rect.color,
              }}
              onMouseEnter={() => setHoveredId(rect.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelectFolder(rect.path)}
              title={`${rect.label} — ${formatBytes(rect.size)} (${formatPercent(rect.size, root.size)})`}
            >
              {isLarge ? (
                <>
                  <span className="treemap-label">{rect.label}</span>
                  <span className="treemap-size">
                    {formatBytes(rect.size)} · {formatPercent(rect.size, root.size)}
                  </span>
                </>
              ) : isMedium ? (
                <span className="treemap-label-sm">{rect.label}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="treemap-status">
        {hovered ? (
          <>
            <span
              className="dot"
              style={{ backgroundColor: hovered.color }}
            />
            <span className="treemap-status-name">{hovered.label}</span>
            <span className="mono">{formatBytes(hovered.size)}</span>
            <span className="muted">
              ({formatPercent(hovered.size, root.size)} of scan)
            </span>
            <span className="treemap-status-path">{hovered.path}</span>
          </>
        ) : (
          <span className="muted">
            Hover a block to inspect size and path · Click any block to open that folder
          </span>
        )}
      </div>
    </div>
  );
}
