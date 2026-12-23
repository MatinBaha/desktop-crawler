import type { CategoryId, ScanResult } from '../types';
import {
  formatBytes,
  formatDuration,
  formatNumber,
  formatPercent,
} from '../utils/format';
import { IconAlert, IconExternal, IconFolder, IconShield, IconSparkle } from './Icons';
import { Treemap } from './Treemap';

interface OverviewTabProps {
  scan: ScanResult;
  onBrowseFolder: (folderPath: string) => void;
  onFilterCategory: (category: CategoryId) => void;
  onOpenCleanup: () => void;
  onReveal: (targetPath: string) => void;
}

export function OverviewTab({
  scan,
  onBrowseFolder,
  onFilterCategory,
  onOpenCleanup,
  onReveal,
}: OverviewTabProps) {
  const drive = scan.driveInfo;
  const activeCategories = scan.categories.filter((c) => c.size > 0);
  const top3Size = scan.topFolders.slice(0, 3).reduce((s, f) => s + f.size, 0);
  const top3Pct = scan.totalBytes > 0 ? Math.round((top3Size / scan.totalBytes) * 100) : 0;
  const maxFolderSize = scan.topFolders[0]?.size || 1;
  const totalReclaimable = scan.reclaimableSafeBytes + scan.reclaimableReviewBytes;

  return (
    <div className="tab-stack">
      {/* Plain-English summary insight */}
      <section className="insight-banner">
        <div className="insight-copy">
          <div className="insight-headline">
            {scan.isDriveRoot && drive
              ? `${formatBytes(drive.usedBytes)} used of ${formatBytes(drive.totalBytes)} on ${drive.mount}`
              : `${formatBytes(scan.totalBytes)} analyzed in ${scan.rootPath}`}
          </div>
          <p className="insight-sub">
            {scan.topFolders.length >= 3 ? (
              <>
                Your top 3 folders hold{' '}
                <strong className="mono">{formatBytes(top3Size)}</strong> ({top3Pct}% of scanned
                space).{' '}
              </>
            ) : null}
            {totalReclaimable > 0 ? (
              <>
                Found{' '}
                <strong className="mono text-safe">
                  {formatBytes(scan.reclaimableSafeBytes)}
                </strong>{' '}
                in safe-to-clear caches/temp files
                {scan.reclaimableReviewBytes > 0 ? (
                  <>
                    {' '}
                    and{' '}
                    <strong className="mono text-review">
                      {formatBytes(scan.reclaimableReviewBytes)}
                    </strong>{' '}
                    worth reviewing.
                  </>
                ) : (
                  '.'
                )}
              </>
            ) : (
              <>
                Scanned {formatNumber(scan.totalFiles)} files across{' '}
                {formatNumber(scan.totalFolders)} folders in{' '}
                {formatDuration(scan.scanDurationMs)}.
              </>
            )}
          </p>
        </div>
        {totalReclaimable > 0 ? (
          <button type="button" className="btn btn-primary" onClick={onOpenCleanup}>
            <IconSparkle size={15} />
            Review Cleanup ({formatBytes(totalReclaimable)})
          </button>
        ) : null}
      </section>

      {/* Drive & Scan Totals Breakdown */}
      <section className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Scanned Data</span>
          <span className="stat-value mono">{formatBytes(scan.totalBytes)}</span>
          <span className="stat-meta">
            {formatNumber(scan.totalFiles)} files · {formatNumber(scan.totalFolders)} folders
          </span>
        </div>

        <div className="stat-card">
          <span className="stat-label">Safe to Clear</span>
          <span className="stat-value mono text-safe">
            {formatBytes(scan.reclaimableSafeBytes)}
          </span>
          <span className="stat-meta">Temp files, browser &amp; dev caches</span>
        </div>

        <div className="stat-card">
          <span className="stat-label">Worth Reviewing</span>
          <span className="stat-value mono text-review">
            {formatBytes(scan.reclaimableReviewBytes)}
          </span>
          <span className="stat-meta">Downloads installers, node_modules, builds</span>
        </div>

        <div className="stat-card">
          <span className="stat-label">
            {scan.isDriveRoot && drive ? 'Free Space Left' : 'Scan Time'}
          </span>
          <span className="stat-value mono">
            {scan.isDriveRoot && drive
              ? formatBytes(drive.freeBytes)
              : formatDuration(scan.scanDurationMs)}
          </span>
          <span className="stat-meta">
            {scan.isDriveRoot && drive
              ? `${formatPercent(drive.freeBytes, drive.totalBytes)} free · ${formatDuration(scan.scanDurationMs)} scan`
              : `${formatNumber(scan.skippedCount)} unreadable paths skipped`}
          </span>
        </div>
      </section>

      {/* Drive Allocation Bar (when scanning drive root) */}
      {scan.isDriveRoot && drive ? (
        <section className="panel">
          <div className="panel-head">
            <h3>Drive Space Breakdown</h3>
            <span className="muted mono">
              {drive.mount} ({drive.filesystem})
            </span>
          </div>
          <div className="stacked-bar lg">
            <div
              className="seg"
              style={{
                width: `${(scan.totalBytes / drive.totalBytes) * 100}%`,
                backgroundColor: '#4f8cff',
              }}
              title={`Scanned files: ${formatBytes(scan.totalBytes)}`}
            />
            {scan.unaccountedBytes > 0 ? (
              <div
                className="seg"
                style={{
                  width: `${(scan.unaccountedBytes / drive.totalBytes) * 100}%`,
                  backgroundColor: '#64748b',
                }}
                title={`Protected / OS / System reserved: ${formatBytes(scan.unaccountedBytes)}`}
              />
            ) : null}
          </div>
          <div className="legend-row">
            <span className="legend-chip">
              <span className="dot" style={{ backgroundColor: '#4f8cff' }} />
              Scanned files: <strong className="mono">{formatBytes(scan.totalBytes)}</strong>
            </span>
            {scan.unaccountedBytes > 0 ? (
              <span className="legend-chip">
                <span className="dot" style={{ backgroundColor: '#64748b' }} />
                Protected / OS reserved:{' '}
                <strong className="mono">{formatBytes(scan.unaccountedBytes)}</strong>
              </span>
            ) : null}
            <span className="legend-chip">
              <span className="dot" style={{ backgroundColor: '#252a36' }} />
              Free: <strong className="mono">{formatBytes(drive.freeBytes)}</strong>
            </span>
          </div>
          {scan.unaccountedBytes > 512 * 1024 * 1024 ? (
            <p className="panel-note">
              <IconShield size={14} />{' '}
              About <strong className="mono">{formatBytes(scan.unaccountedBytes)}</strong> is
              used by protected Windows areas (System Restore points, WinSxS, NTFS metadata, or
              folders requiring Administrator permission — {formatNumber(scan.skippedCount)}{' '}
              paths skipped).
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Visual Block Map (Treemap) */}
      <section className="panel">
        <div className="panel-head">
          <h3>Where Your Space Went</h3>
          <span className="muted">Largest folders shown proportionally</span>
        </div>
        <Treemap root={scan.rootNode} onSelectFolder={onBrowseFolder} />
      </section>

      {/* Two-column: Top Folders + File Type Categories */}
      <div className="two-col">
        <section className="panel">
          <div className="panel-head">
            <h3>Largest Folders</h3>
            <span className="muted">Click a folder to inspect inside</span>
          </div>
          <div className="bar-list">
            {scan.topFolders.length === 0 ? (
              <div className="empty-inline">No subfolders inside this location.</div>
            ) : (
              scan.topFolders.slice(0, 10).map((folder) => {
                const ratio = (folder.size / maxFolderSize) * 100;
                return (
                  <button
                    key={folder.path}
                    type="button"
                    className="bar-row"
                    onClick={() => onBrowseFolder(folder.path)}
                    title={`Open ${folder.path}`}
                  >
                    <div className="bar-row-top">
                      <span className="bar-row-name">
                        <IconFolder size={14} />
                        <span className="truncate">{folder.name}</span>
                      </span>
                      <span className="bar-row-stats mono">
                        {formatBytes(folder.size)}{' '}
                        <span className="muted">
                          ({formatPercent(folder.size, scan.totalBytes)})
                        </span>
                      </span>
                    </div>
                    <div className="mini-track">
                      <div className="mini-fill" style={{ width: `${Math.max(1.5, ratio)}%` }} />
                    </div>
                    <div className="bar-row-sub">
                      {formatNumber(folder.fileCount)} files ·{' '}
                      {formatNumber(folder.folderCount)} folders
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3>Space by File Type</h3>
            <span className="muted">Click a category to list its files</span>
          </div>
          <div className="stacked-bar">
            {activeCategories.map((cat) => (
              <div
                key={cat.id}
                className="seg"
                style={{
                  width: `${(cat.size / Math.max(1, scan.totalBytes)) * 100}%`,
                  backgroundColor: cat.color,
                }}
                title={`${cat.label}: ${formatBytes(cat.size)}`}
              />
            ))}
          </div>
          <div className="cat-list">
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className="cat-row"
                onClick={() => onFilterCategory(cat.id)}
              >
                <span className="cat-left">
                  <span className="dot" style={{ backgroundColor: cat.color }} />
                  <span className="cat-name">{cat.label}</span>
                </span>
                <span className="cat-right mono">
                  {formatBytes(cat.size)}{' '}
                  <span className="muted">
                    ({formatPercent(cat.size, scan.totalBytes)})
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Windows System Files Explanation */}
      {scan.systemItems.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h3>Windows System Files Found</h3>
            <span className="muted">Explained — do not delete manually</span>
          </div>
          <div className="sys-list">
            {scan.systemItems.map((sys) => (
              <div key={sys.path} className="sys-item">
                <div className="sys-head">
                  <div className="sys-name-row">
                    <IconAlert size={14} />
                    <strong>{sys.name}</strong>
                    <span className="mono muted">{formatBytes(sys.size)}</span>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    title="Show in Explorer"
                    onClick={() => onReveal(sys.path)}
                  >
                    <IconExternal size={14} />
                  </button>
                </div>
                <p className="sys-desc">{sys.explanation}</p>
                <p className="sys-tip">{sys.howToManage}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
