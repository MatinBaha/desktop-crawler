import { useCallback, useEffect, useState } from 'react';
import { BrowseTab } from './components/BrowseTab';
import { CleanupTab } from './components/CleanupTab';
import {
  ConfirmDeleteModal,
  type PendingDeleteItem,
} from './components/ConfirmDeleteModal';
import {
  IconCheck,
  IconClose,
  IconDownload,
  IconDrive,
  IconFolder,
  IconLogo,
  IconRefresh,
  IconSparkle,
} from './components/Icons';
import { LargestFilesTab } from './components/LargestFilesTab';
import { OverviewTab } from './components/OverviewTab';
import type {
  CategoryId,
  DriveInfo,
  QuickLocation,
  ScanProgress,
  ScanResult,
} from './types';
import {
  formatBytes,
  formatDuration,
  formatNumber,
  formatPercent,
  shortenMiddle,
} from './utils/format';

type TabId = 'overview' | 'browse' | 'largest' | 'cleanup';

interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

export function App() {
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [quickLocations, setQuickLocations] = useState<QuickLocation[]>([]);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [browsePath, setBrowsePath] = useState<string>('');
  const [browseRefreshToken, setBrowseRefreshToken] = useState(0);
  const [largestCategory, setLargestCategory] = useState<CategoryId | 'all'>('all');

  const [pendingDelete, setPendingDelete] = useState<PendingDeleteItem[] | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const showToast = useCallback(
    (kind: Toast['kind'], message: string) => {
      const id = Date.now();
      setToast({ id, kind, message });
      window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 3600);
    },
    []
  );

  const loadLocations = useCallback(async () => {
    try {
      const [d, q] = await Promise.all([
        window.crawlerAPI.getDrives(),
        window.crawlerAPI.getQuickLocations(),
      ]);
      setDrives(d);
      setQuickLocations(q);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    loadLocations();

    const offProgress = window.crawlerAPI.onScanProgress((p) => {
      setProgress(p);
    });
    const offComplete = window.crawlerAPI.onScanComplete((result) => {
      setScanning(false);
      setProgress(null);
      setScan(result);
      setBrowsePath(result.rootPath);
      setActiveTab('overview');
      setErrorMsg(null);
      loadLocations();
    });
    const offCancelled = window.crawlerAPI.onScanCancelled(() => {
      setScanning(false);
      setProgress(null);
    });
    const offError = window.crawlerAPI.onScanError((msg) => {
      setScanning(false);
      setProgress(null);
      setErrorMsg(msg);
    });

    return () => {
      offProgress();
      offComplete();
      offCancelled();
      offError();
    };
  }, [loadLocations]);

  const startScan = useCallback(async (targetPath: string) => {
    setErrorMsg(null);
    setProgress(null);
    setScanning(true);
    setExportMenuOpen(false);
    const res = await window.crawlerAPI.startScan(targetPath);
    if (!res.ok) {
      setScanning(false);
      setErrorMsg(res.error || 'Could not start scan.');
    }
  }, []);

  const handlePickFolder = useCallback(async () => {
    const picked = await window.crawlerAPI.pickFolder();
    if (picked) {
      startScan(picked);
    }
  }, [startScan]);

  const handleBrowseFolder = useCallback((folderPath: string) => {
    setBrowsePath(folderPath);
    setActiveTab('browse');
  }, []);

  const handleFilterCategory = useCallback((category: CategoryId) => {
    setLargestCategory(category);
    setActiveTab('largest');
  }, []);

  const handleReveal = useCallback((targetPath: string) => {
    window.crawlerAPI.showInExplorer(targetPath);
  }, []);

  const handleOpen = useCallback(
    async (targetPath: string) => {
      const err = await window.crawlerAPI.openPath(targetPath);
      if (err) showToast('error', `Could not open item: ${err}`);
    },
    [showToast]
  );

  const handleCopy = useCallback(
    async (targetPath: string) => {
      await window.crawlerAPI.copyPath(targetPath);
      showToast('info', 'Path copied to clipboard');
    },
    [showToast]
  );

  const handleConfirmDelete = useCallback(
    async (mode: 'trash' | 'permanent') => {
      if (!pendingDelete) return;
      setDeleteBusy(true);
      try {
        const res = await window.crawlerAPI.deleteItems(
          pendingDelete.map((it) => ({ path: it.path, isDir: it.isDir })),
          mode
        );
        if (res.updatedScan) {
          setScan(res.updatedScan);
        }
        setBrowseRefreshToken((n) => n + 1);
        loadLocations();

        const okCount = res.results.filter((r) => r.ok).length;
        const failed = res.results.filter((r) => !r.ok);
        if (okCount > 0 && failed.length === 0) {
          showToast(
            'success',
            mode === 'trash'
              ? `Moved ${okCount} item${okCount === 1 ? '' : 's'} to Recycle Bin (${formatBytes(res.totalFreedBytes)})`
              : `Permanently removed ${okCount} item${okCount === 1 ? '' : 's'} (${formatBytes(res.totalFreedBytes)})`
          );
        } else if (okCount > 0 && failed.length > 0) {
          showToast(
            'info',
            `Removed ${okCount} (${formatBytes(res.totalFreedBytes)}), ${failed.length} could not be removed (locked or protected)`
          );
        } else {
          showToast(
            'error',
            failed[0]?.error || 'Could not remove selected items.'
          );
        }
      } finally {
        setDeleteBusy(false);
        setPendingDelete(null);
      }
    },
    [pendingDelete, loadLocations, showToast]
  );

  const handleExport = useCallback(
    async (format: 'csv' | 'json') => {
      setExportMenuOpen(false);
      const res = await window.crawlerAPI.exportReport(format);
      if (res.canceled) return;
      if (res.ok && res.filePath) {
        showToast('success', `Report saved to ${res.filePath}`);
      } else {
        showToast('error', res.error || 'Failed to export report.');
      }
    },
    [showToast]
  );

  const handleGoHome = useCallback(() => {
    setScan(null);
    setErrorMsg(null);
    setExportMenuOpen(false);
    loadLocations();
  }, [loadLocations]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button type="button" className="brand" onClick={handleGoHome}>
          <IconLogo size={24} />
          <span>Desktop Crawler</span>
        </button>

        {scan && !scanning ? (
          <>
            <div className="topbar-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'overview'}
                className={`tab-btn ${activeTab === 'overview' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                Overview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'browse'}
                className={`tab-btn ${activeTab === 'browse' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('browse')}
              >
                Browse
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'largest'}
                className={`tab-btn ${activeTab === 'largest' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('largest')}
              >
                Largest Files
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'cleanup'}
                className={`tab-btn ${activeTab === 'cleanup' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('cleanup')}
              >
                Cleanup
                {scan.reclaimableSafeBytes > 0 ? (
                  <span className="tab-badge mono">
                    {formatBytes(scan.reclaimableSafeBytes, 0)}
                  </span>
                ) : null}
              </button>
            </div>

            <div className="topbar-actions">
              <div className="export-wrap">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setExportMenuOpen((v) => !v)}
                >
                  <IconDownload size={14} />
                  Export
                </button>
                {exportMenuOpen ? (
                  <div className="dropdown-menu">
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => handleExport('csv')}
                    >
                      Export as CSV Spreadsheet
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => handleExport('json')}
                    >
                      Export as JSON Report
                    </button>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => startScan(scan.rootPath)}
                title="Re-scan current location"
              >
                <IconRefresh size={14} />
                Re-scan
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleGoHome}
              >
                Change
              </button>
            </div>
          </>
        ) : (
          <div className="topbar-tagline muted">
            Fast, lightweight disk space analyzer
          </div>
        )}
      </header>

      <main className="main-content">
        {errorMsg ? (
          <div className="error-banner">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setErrorMsg(null)}
            >
              <IconClose size={14} />
            </button>
          </div>
        ) : null}

        {scanning ? (
          <div className="scanning-screen">
            <div className="scan-card">
              <div className="scan-spinner" aria-hidden="true" />
              <h2>
                {progress?.phase === 'finalizing'
                  ? 'Building your report…'
                  : 'Scanning disk space…'}
              </h2>
              <div className="scan-stats">
                <div>
                  <span className="scan-stat-val mono">
                    {formatBytes(progress?.scannedBytes ?? 0)}
                  </span>
                  <span className="scan-stat-lbl">Found so far</span>
                </div>
                <div>
                  <span className="scan-stat-val mono">
                    {formatNumber(progress?.scannedFiles ?? 0)}
                  </span>
                  <span className="scan-stat-lbl">Files</span>
                </div>
                <div>
                  <span className="scan-stat-val mono">
                    {formatNumber(progress?.scannedFolders ?? 0)}
                  </span>
                  <span className="scan-stat-lbl">Folders</span>
                </div>
                <div>
                  <span className="scan-stat-val mono">
                    {formatDuration(progress?.elapsedMs ?? 0)}
                  </span>
                  <span className="scan-stat-lbl">Elapsed</span>
                </div>
              </div>
              <p className="scan-path mono" title={progress?.currentPath || ''}>
                {progress?.currentPath
                  ? shortenMiddle(progress.currentPath, 76)
                  : 'Starting worker thread…'}
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => window.crawlerAPI.cancelScan()}
              >
                Cancel Scan
              </button>
            </div>
          </div>
        ) : !scan ? (
          <div className="home-screen">
            <div className="home-hero">
              <h1>Where did your disk space go?</h1>
              <p className="home-lead">
                Pick a drive or folder to analyze every file, uncover hidden caches and space hogs,
                and safely clean up gigabytes you don&apos;t need.
              </p>
            </div>

            <section className="home-section">
              <div className="section-label-row">
                <h2>Drives</h2>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handlePickFolder}
                >
                  <IconFolder size={14} />
                  Choose Any Folder…
                </button>
              </div>
              <div className="drive-grid">
                {drives.map((d) => {
                  const usedPct =
                    d.totalBytes > 0 ? (d.usedBytes / d.totalBytes) * 100 : 0;
                  const isHigh = usedPct >= 85;
                  return (
                    <button
                      key={d.mount}
                      type="button"
                      className="drive-card"
                      onClick={() => startScan(d.mount)}
                    >
                      <div className="drive-card-head">
                        <div className="drive-card-title">
                          <span className="drive-icon">
                            <IconDrive size={19} />
                          </span>
                          <div>
                            <div className="drive-name">
                              {d.label} ({d.mount.replace(/\\$/, '')})
                            </div>
                            <div className="drive-sub muted">
                              {d.driveType} · {d.filesystem || 'NTFS'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`drive-pct mono ${isHigh ? 'is-high' : ''}`}
                        >
                          {formatPercent(d.usedBytes, d.totalBytes)} used
                        </span>
                      </div>
                      <div className="drive-bar">
                        <div
                          className={`drive-bar-fill ${isHigh ? 'is-high' : ''}`}
                          style={{ width: `${Math.min(100, usedPct)}%` }}
                        />
                      </div>
                      <div className="drive-card-foot mono">
                        <span>{formatBytes(d.usedBytes)} used</span>
                        <span className="muted">
                          {formatBytes(d.freeBytes)} free of{' '}
                          {formatBytes(d.totalBytes)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {quickLocations.length > 0 ? (
              <section className="home-section">
                <div className="section-label-row">
                  <h2>Quick Scans</h2>
                </div>
                <div className="quick-grid">
                  {quickLocations.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      className="quick-card"
                      onClick={() => startScan(loc.path)}
                    >
                      <span className="quick-icon">
                        <IconFolder size={17} />
                      </span>
                      <div className="quick-text">
                        <div className="quick-name">{loc.label}</div>
                        <div className="quick-desc">{loc.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <p className="home-foot muted">
              <IconSparkle size={13} /> Read-only during scan · Files are moved to Recycle Bin by
              default · Protected Windows OS paths cannot be deleted.
            </p>
          </div>
        ) : activeTab === 'overview' ? (
          <OverviewTab
            scan={scan}
            onBrowseFolder={handleBrowseFolder}
            onFilterCategory={handleFilterCategory}
            onOpenCleanup={() => setActiveTab('cleanup')}
            onReveal={handleReveal}
          />
        ) : activeTab === 'browse' ? (
          <BrowseTab
            rootPath={scan.rootPath}
            currentPath={browsePath || scan.rootPath}
            scanTotalBytes={scan.totalBytes}
            refreshToken={browseRefreshToken}
            onNavigate={setBrowsePath}
            onRequestDelete={setPendingDelete}
            onReveal={handleReveal}
            onOpen={handleOpen}
            onCopy={handleCopy}
          />
        ) : activeTab === 'largest' ? (
          <LargestFilesTab
            scan={scan}
            initialCategory={largestCategory}
            onCategoryChange={setLargestCategory}
            onRequestDelete={setPendingDelete}
            onReveal={handleReveal}
            onOpen={handleOpen}
            onCopy={handleCopy}
          />
        ) : (
          <CleanupTab
            scan={scan}
            onRequestDelete={setPendingDelete}
            onReveal={handleReveal}
            onCopy={handleCopy}
          />
        )}
      </main>

      {pendingDelete ? (
        <ConfirmDeleteModal
          items={pendingDelete}
          busy={deleteBusy}
          onCancel={() => !deleteBusy && setPendingDelete(null)}
          onConfirm={handleConfirmDelete}
        />
      ) : null}

      {toast ? (
        <div className={`toast toast-${toast.kind}`} role="status">
          {toast.kind === 'success' ? <IconCheck size={15} /> : null}
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}
export default App;
