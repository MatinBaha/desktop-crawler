import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker } from 'worker_threads';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  shell,
} from 'electron';
import {
  checkPathProtection,
  classifyExtension,
  isDriveRootPath,
  normalizeWinPath,
} from './categories';
import type { CompactFolderNode } from './scanner.worker';
import type {
  DeleteResult,
  DeleteResultItem,
  DeleteTarget,
  DriveInfo,
  ExportResult,
  FolderEntryView,
  FolderViewResponse,
  QuickLocation,
  ScanProgress,
  ScanResult,
  TreeFolderSummary,
} from './types';

let mainWindow: BrowserWindow | null = null;
let activeWorker: Worker | null = null;

// In-memory index of the latest completed scan
let currentScan: ScanResult | null = null;
let currentNodes: CompactFolderNode[] = [];
let pathToNodeIdx = new Map<string, number>();

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0f1115',
    title: 'Desktop Crawler',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function runPowerShellJson<T>(script: string): Promise<T | null> {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 8000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout.trim()) {
          resolve(null);
          return;
        }
        try {
          resolve(JSON.parse(stdout) as T);
        } catch {
          resolve(null);
        }
      }
    );
  });
}

async function listDrives(): Promise<DriveInfo[]> {
  if (process.platform === 'win32') {
    const raw = await runPowerShellJson<
      | Array<{
          DeviceID: string;
          VolumeName: string | null;
          FileSystem: string | null;
          Size: number | null;
          FreeSpace: number | null;
          DriveType: number;
        }>
      | {
          DeviceID: string;
          VolumeName: string | null;
          FileSystem: string | null;
          Size: number | null;
          FreeSpace: number | null;
          DriveType: number;
        }
    >(
      'Get-CimInstance Win32_LogicalDisk | Where-Object { $_.Size -gt 0 } | Select-Object DeviceID,VolumeName,FileSystem,Size,FreeSpace,DriveType | ConvertTo-Json -Compress'
    );

    if (raw) {
      const list = Array.isArray(raw) ? raw : [raw];
      return list.map((d) => {
        const total = Number(d.Size) || 0;
        const free = Number(d.FreeSpace) || 0;
        const typeLabel =
          d.DriveType === 2
            ? 'Removable'
            : d.DriveType === 3
              ? 'Local Disk'
              : d.DriveType === 4
                ? 'Network'
                : 'Drive';
        return {
          mount: `${d.DeviceID}\\`,
          label: d.VolumeName?.trim() || typeLabel,
          filesystem: d.FileSystem || 'Unknown',
          totalBytes: total,
          freeBytes: free,
          usedBytes: Math.max(0, total - free),
          driveType: typeLabel,
        };
      });
    }

    // Fallback: probe drive letters with statfs
    const drives: DriveInfo[] = [];
    for (let code = 67; code <= 90; code++) {
      const mount = `${String.fromCharCode(code)}:\\`;
      try {
        const stats = await fs.promises.statfs(mount);
        const total = stats.bsize * stats.blocks;
        const free = stats.bsize * stats.bavail;
        if (total > 0) {
          drives.push({
            mount,
            label: 'Local Disk',
            filesystem: '',
            totalBytes: total,
            freeBytes: free,
            usedBytes: Math.max(0, total - free),
            driveType: 'Local Disk',
          });
        }
      } catch {
        // drive doesn't exist
      }
    }
    return drives;
  }

  // Non-Windows fallback
  try {
    const stats = await fs.promises.statfs('/');
    const total = stats.bsize * stats.blocks;
    const free = stats.bsize * stats.bavail;
    return [
      {
        mount: '/',
        label: 'Root',
        filesystem: '',
        totalBytes: total,
        freeBytes: free,
        usedBytes: Math.max(0, total - free),
        driveType: 'Local Disk',
      },
    ];
  } catch {
    return [];
  }
}

async function getQuickLocations(): Promise<QuickLocation[]> {
  const home = os.homedir();
  const candidates: QuickLocation[] = [
    {
      id: 'home',
      label: 'User Profile',
      path: home,
      description: 'Documents, Desktop, Downloads, AppData, and dev caches',
    },
    {
      id: 'downloads',
      label: 'Downloads',
      path: path.join(home, 'Downloads'),
      description: 'Often full of old installers, ZIPs, and videos',
    },
    {
      id: 'appdata',
      label: 'AppData',
      path: path.join(home, 'AppData'),
      description: 'Hidden app caches, temp files, browser & IDE data',
    },
    {
      id: 'desktop',
      label: 'Desktop',
      path: path.join(home, 'Desktop'),
      description: 'Files and folders saved directly on your desktop',
    },
  ];

  const existing: QuickLocation[] = [];
  for (const loc of candidates) {
    try {
      await fs.promises.access(loc.path);
      existing.push(loc);
    } catch {
      // skip missing
    }
  }
  return existing;
}

function buildCompactTreeSummaryFromNodes(
  nodes: CompactFolderNode[],
  idx: number,
  rootSize: number,
  depth: number,
  maxDepth: number,
  maxChildren: number
): TreeFolderSummary {
  const node = nodes[idx];
  const sortedChildrenIdx = [...node.childrenIdx].sort(
    (a, b) => nodes[b].size - nodes[a].size
  );

  const children: TreeFolderSummary[] = [];
  let hasMore = false;

  if (depth < maxDepth) {
    for (const cIdx of sortedChildrenIdx) {
      const child = nodes[cIdx];
      if (child.size <= 0) continue;
      if (children.length >= maxChildren) {
        hasMore = true;
        break;
      }
      if (depth >= 2 && rootSize > 0 && child.size / rootSize < 0.001) {
        hasMore = true;
        break;
      }
      children.push(
        buildCompactTreeSummaryFromNodes(
          nodes,
          cIdx,
          rootSize,
          depth + 1,
          maxDepth,
          maxChildren
        )
      );
    }
  } else if (sortedChildrenIdx.length > 0) {
    hasMore = true;
  }

  return {
    name: node.name,
    path: node.path,
    size: node.size,
    fileCount: node.fileCount,
    folderCount: node.folderCount,
    mtimeMs: node.mtimeMs,
    children,
    hasMoreChildren: hasMore,
  };
}

function recomputeReclaimable(scan: ScanResult): void {
  let safe = 0;
  let review = 0;
  for (const g of scan.cleanupGroups) {
    g.totalSize = g.items.reduce((sum, i) => sum + i.size, 0);
    g.itemCount = g.items.length;
    if (g.safety === 'safe') safe += g.totalSize;
    else if (g.safety === 'review') review += g.totalSize;
  }
  scan.cleanupGroups = scan.cleanupGroups.filter((g) => g.items.length > 0);
  scan.reclaimableSafeBytes = safe;
  scan.reclaimableReviewBytes = review;
}

function subtractDeletedFromScan(
  targetPath: string,
  isDir: boolean,
  fallbackSize: number
): number {
  if (!currentScan || currentNodes.length === 0) return fallbackSize;
  const norm = normalizeWinPath(targetPath);
  const normPrefix = norm.endsWith('\\') ? norm : `${norm}\\`;
  let freedBytes = fallbackSize;
  let freedFiles = isDir ? 0 : 1;
  let freedFolders = 0;

  if (isDir) {
    const idx = pathToNodeIdx.get(norm);
    if (idx !== undefined) {
      const node = currentNodes[idx];
      freedBytes = node.size;
      freedFiles = node.fileCount;
      freedFolders = node.folderCount + 1;

      // Detach from parent and subtract up the chain
      if (node.parentIdx >= 0) {
        const parent = currentNodes[node.parentIdx];
        parent.childrenIdx = parent.childrenIdx.filter((c) => c !== idx);
        let pIdx = node.parentIdx;
        while (pIdx >= 0) {
          const p = currentNodes[pIdx];
          p.size = Math.max(0, p.size - freedBytes);
          p.fileCount = Math.max(0, p.fileCount - freedFiles);
          p.folderCount = Math.max(0, p.folderCount - freedFolders);
          pIdx = p.parentIdx;
        }
      }
      node.size = 0;
      node.fileCount = 0;
      node.folderCount = 0;
      pathToNodeIdx.delete(norm);
    }
  } else {
    const parentDir = normalizeWinPath(path.dirname(targetPath));
    const parentIdx = pathToNodeIdx.get(parentDir);
    if (parentIdx !== undefined) {
      const parent = currentNodes[parentIdx];
      parent.ownSize = Math.max(0, parent.ownSize - freedBytes);
      parent.ownFiles = Math.max(0, parent.ownFiles - 1);
      let pIdx = parentIdx;
      while (pIdx >= 0) {
        const p = currentNodes[pIdx];
        p.size = Math.max(0, p.size - freedBytes);
        p.fileCount = Math.max(0, p.fileCount - 1);
        pIdx = p.parentIdx;
      }
    }
  }

  const matchesTarget = (itemPath: string): boolean => {
    const n = normalizeWinPath(itemPath);
    return n === norm || (isDir && n.startsWith(normPrefix));
  };

  currentScan.totalBytes = Math.max(0, currentScan.totalBytes - freedBytes);
  currentScan.totalFiles = Math.max(0, currentScan.totalFiles - freedFiles);
  if (isDir) {
    currentScan.totalFolders = Math.max(
      0,
      currentScan.totalFolders - freedFolders
    );
  }

  // Update categories for removed flat file entries
  for (const f of currentScan.largestFiles) {
    if (matchesTarget(f.path)) {
      const cat = currentScan.categories.find((c) => c.id === f.category);
      if (cat) {
        cat.size = Math.max(0, cat.size - f.size);
        cat.count = Math.max(0, cat.count - 1);
      }
    }
  }

  currentScan.largestFiles = currentScan.largestFiles.filter(
    (f) => !matchesTarget(f.path)
  );
  currentScan.staleLargeFiles = currentScan.staleLargeFiles.filter(
    (f) => !matchesTarget(f.path)
  );
  for (const group of currentScan.cleanupGroups) {
    group.items = group.items.filter((i) => !matchesTarget(i.path));
  }
  recomputeReclaimable(currentScan);

  if (currentScan.driveInfo && currentScan.isDriveRoot) {
    currentScan.driveInfo.freeBytes = Math.min(
      currentScan.driveInfo.totalBytes,
      currentScan.driveInfo.freeBytes + freedBytes
    );
    currentScan.driveInfo.usedBytes = Math.max(
      0,
      currentScan.driveInfo.totalBytes - currentScan.driveInfo.freeBytes
    );
    currentScan.unaccountedBytes = Math.max(
      0,
      currentScan.driveInfo.usedBytes - currentScan.totalBytes
    );
  }

  currentScan.rootNode = buildCompactTreeSummaryFromNodes(
    currentNodes,
    0,
    currentScan.totalBytes,
    0,
    4,
    24
  );
  currentScan.topFolders = [...currentNodes[0].childrenIdx]
    .sort((a, b) => currentNodes[b].size - currentNodes[a].size)
    .slice(0, 15)
    .map((idx) => {
      const n = currentNodes[idx];
      return {
        name: n.name,
        path: n.path,
        size: n.size,
        fileCount: n.fileCount,
        folderCount: n.folderCount,
        mtimeMs: n.mtimeMs,
        children: [],
        hasMoreChildren: n.childrenIdx.length > 0,
      };
    });

  return freedBytes;
}

function stopActiveWorker(): void {
  if (activeWorker) {
    try {
      activeWorker.postMessage({ type: 'cancel' });
    } catch {
      // ignore
    }
    activeWorker = null;
  }
}

async function startScan(targetPath: string): Promise<{ ok: boolean; error?: string }> {
  stopActiveWorker();

  const resolved = path.resolve(targetPath);
  try {
    const stat = await fs.promises.stat(resolved);
    if (!stat.isDirectory()) {
      return { ok: false, error: 'Selected path is not a folder or drive.' };
    }
  } catch (err) {
    return {
      ok: false,
      error: `Cannot access path: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const drives = await listDrives();
  const rootLetter = resolved.slice(0, 2).toUpperCase();
  const matchedDrive =
    drives.find((d) => d.mount.slice(0, 2).toUpperCase() === rootLetter) ?? null;

  const workerPath = path.join(__dirname, 'scanner.worker.js');
  const worker = new Worker(workerPath, {
    workerData: { rootPath: resolved },
  });
  activeWorker = worker;

  worker.on('message', (msg: {
    type: 'progress' | 'complete' | 'cancelled' | 'error';
    progress?: ScanProgress;
    payload?: Omit<
      ScanResult,
      | 'scanId'
      | 'scannedAt'
      | 'driveInfo'
      | 'unaccountedBytes'
      | 'reclaimableSafeBytes'
      | 'reclaimableReviewBytes'
    > & { compactNodes: CompactFolderNode[] };
    error?: string;
  }) => {
    if (activeWorker !== worker) return;

    if (msg.type === 'progress' && msg.progress) {
      mainWindow?.webContents.send('scan:progress', msg.progress);
      return;
    }

    if (msg.type === 'cancelled') {
      activeWorker = null;
      mainWindow?.webContents.send('scan:cancelled');
      return;
    }

    if (msg.type === 'error') {
      activeWorker = null;
      mainWindow?.webContents.send(
        'scan:error',
        msg.error || 'Unknown scan error.'
      );
      return;
    }

    if (msg.type === 'complete' && msg.payload) {
      activeWorker = null;
      const { compactNodes, ...rest } = msg.payload;
      currentNodes = compactNodes;
      pathToNodeIdx = new Map();
      for (let i = 0; i < compactNodes.length; i++) {
        pathToNodeIdx.set(normalizeWinPath(compactNodes[i].path), i);
      }

      const isRoot = isDriveRootPath(resolved);
      const unaccountedBytes =
        isRoot && matchedDrive
          ? Math.max(0, matchedDrive.usedBytes - rest.totalBytes)
          : 0;

      const scanResult: ScanResult = {
        ...rest,
        scanId: crypto.randomUUID(),
        scannedAt: Date.now(),
        driveInfo: matchedDrive,
        unaccountedBytes,
        reclaimableSafeBytes: 0,
        reclaimableReviewBytes: 0,
      };
      recomputeReclaimable(scanResult);
      currentScan = scanResult;

      mainWindow?.webContents.send('scan:complete', scanResult);
    }
  });

  worker.on('error', (err) => {
    if (activeWorker !== worker) return;
    activeWorker = null;
    mainWindow?.webContents.send('scan:error', err.message);
  });

  return { ok: true };
}

async function getFolderView(folderPath: string): Promise<FolderViewResponse> {
  const resolved = path.resolve(folderPath);
  const norm = normalizeWinPath(resolved);
  const nodeIdx = pathToNodeIdx.get(norm);
  const node = nodeIdx !== undefined ? currentNodes[nodeIdx] : undefined;

  let parentPath: string | null = null;
  if (currentScan) {
    const rootNorm = normalizeWinPath(currentScan.rootPath);
    if (norm !== rootNorm && !isDriveRootPath(resolved)) {
      const parent = path.dirname(resolved);
      if (parent && parent !== resolved) {
        parentPath = parent;
      }
    }
  } else if (!isDriveRootPath(resolved)) {
    const parent = path.dirname(resolved);
    if (parent && parent !== resolved) parentPath = parent;
  }

  const entries: FolderEntryView[] = [];
  let unreadableCount = 0;

  // Include indexed subfolders with full recursive sizes
  const addedFolderPaths = new Set<string>();
  if (node) {
    for (const cIdx of node.childrenIdx) {
      const child = currentNodes[cIdx];
      const prot = checkPathProtection(child.path);
      addedFolderPaths.add(normalizeWinPath(child.path));
      entries.push({
        name: child.name,
        path: child.path,
        isDir: true,
        size: child.size,
        fileCount: child.fileCount,
        folderCount: child.folderCount,
        ext: '',
        category: 'other',
        mtimeMs: child.mtimeMs,
        isProtected: prot.protected,
        protectedReason: prot.reason,
      });
    }
  }

  // Read direct files live from disk so EVERY file in the folder is visible
  try {
    const dirents = await fs.promises.readdir(resolved, { withFileTypes: true });
    const fileDirents: fs.Dirent[] = [];

    for (const d of dirents) {
      const fullPath = path.join(resolved, d.name);
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory()) {
        if (!addedFolderPaths.has(normalizeWinPath(fullPath))) {
          const prot = checkPathProtection(fullPath);
          entries.push({
            name: d.name,
            path: fullPath,
            isDir: true,
            size: 0,
            fileCount: 0,
            folderCount: 0,
            ext: '',
            category: 'other',
            mtimeMs: 0,
            isProtected: prot.protected,
            protectedReason: prot.reason,
          });
        }
      } else if (d.isFile()) {
        fileDirents.push(d);
      }
    }

    const CHUNK = 48;
    for (let i = 0; i < fileDirents.length; i += CHUNK) {
      const slice = fileDirents.slice(i, i + CHUNK);
      const res = await Promise.all(
        slice.map(async (d) => {
          const fullPath = path.join(resolved, d.name);
          try {
            const st = await fs.promises.lstat(fullPath);
            const ext = path.extname(d.name).toLowerCase();
            const prot = checkPathProtection(fullPath);
            return {
              name: d.name,
              path: fullPath,
              isDir: false,
              size: st.size,
              fileCount: 1,
              folderCount: 0,
              ext,
              category: classifyExtension(ext, fullPath),
              mtimeMs: st.mtimeMs,
              isProtected: prot.protected,
              protectedReason: prot.reason,
            } satisfies FolderEntryView;
          } catch {
            unreadableCount++;
            return null;
          }
        })
      );
      for (const item of res) {
        if (item) entries.push(item);
      }
    }
  } catch {
    unreadableCount++;
  }

  entries.sort((a, b) => b.size - a.size);

  const computedTotal =
    node?.size ?? entries.reduce((sum, e) => sum + e.size, 0);

  return {
    path: resolved,
    parentPath,
    totalSize: computedTotal,
    fileCount: node?.fileCount ?? entries.filter((e) => !e.isDir).length,
    folderCount: node?.folderCount ?? entries.filter((e) => e.isDir).length,
    entries,
    unreadableCount,
  };
}

async function deleteItems(
  targets: DeleteTarget[],
  mode: 'trash' | 'permanent'
): Promise<DeleteResult> {
  const results: DeleteResultItem[] = [];
  let totalFreedBytes = 0;

  // Deduplicate and avoid attempting to delete a child whose parent is already in the list
  const sorted = [...targets].sort((a, b) => a.path.length - b.path.length);
  const kept: DeleteTarget[] = [];
  for (const t of sorted) {
    const tn = normalizeWinPath(t.path);
    const coveredByParent = kept.some((k) => {
      if (!k.isDir) return false;
      const kn = normalizeWinPath(k.path);
      return tn === kn || tn.startsWith(kn.endsWith('\\') ? kn : `${kn}\\`);
    });
    if (!coveredByParent) kept.push(t);
  }

  for (const target of kept) {
    const resolved = path.resolve(target.path);
    const prot = checkPathProtection(resolved);
    if (prot.protected) {
      results.push({
        path: resolved,
        ok: false,
        freedBytes: 0,
        error: prot.reason || 'Protected system path.',
      });
      continue;
    }

    let sizeHint = 0;
    try {
      const st = await fs.promises.lstat(resolved);
      if (!st.isDirectory()) sizeHint = st.size;
    } catch {
      // ignore if missing
    }

    try {
      if (mode === 'trash') {
        await shell.trashItem(resolved);
      } else {
        await fs.promises.rm(resolved, { recursive: true, force: true });
      }
      const freed = subtractDeletedFromScan(resolved, target.isDir, sizeHint);
      totalFreedBytes += freed;
      results.push({ path: resolved, ok: true, freedBytes: freed });
    } catch (err) {
      results.push({
        path: resolved,
        ok: false,
        freedBytes: 0,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to delete (file may be in use or require administrator rights).',
      });
    }
  }

  return {
    mode,
    results,
    totalFreedBytes,
    updatedScan: currentScan,
  };
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function exportReport(format: 'csv' | 'json'): Promise<ExportResult> {
  if (!currentScan) {
    return { ok: false, error: 'No scan data available to export.' };
  }
  if (!mainWindow) {
    return { ok: false, error: 'Window not ready.' };
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const ext = format === 'json' ? 'json' : 'csv';
  const defaultName = `desktop-crawler-report-${stamp}.${ext}`;

  const save = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Disk Analysis Report',
    defaultPath: path.join(os.homedir(), 'Downloads', defaultName),
    filters: [
      format === 'json'
        ? { name: 'JSON Report', extensions: ['json'] }
        : { name: 'CSV Spreadsheet', extensions: ['csv'] },
    ],
  });

  if (save.canceled || !save.filePath) {
    return { ok: false, canceled: true };
  }

  try {
    if (format === 'json') {
      const report = {
        generatedAt: new Date().toISOString(),
        rootPath: currentScan.rootPath,
        summary: {
          totalBytes: currentScan.totalBytes,
          totalFiles: currentScan.totalFiles,
          totalFolders: currentScan.totalFolders,
          skippedCount: currentScan.skippedCount,
          unaccountedBytes: currentScan.unaccountedBytes,
          reclaimableSafeBytes: currentScan.reclaimableSafeBytes,
          reclaimableReviewBytes: currentScan.reclaimableReviewBytes,
          driveInfo: currentScan.driveInfo,
        },
        categories: currentScan.categories,
        topFolders: currentScan.topFolders,
        cleanupGroups: currentScan.cleanupGroups,
        largestFiles: currentScan.largestFiles,
        staleLargeFiles: currentScan.staleLargeFiles,
        systemItems: currentScan.systemItems,
        skippedSamples: currentScan.skippedSamples,
      };
      await fs.promises.writeFile(
        save.filePath,
        JSON.stringify(report, null, 2),
        'utf-8'
      );
    } else {
      const lines: string[] = [
        'Section,Name,Path,Size (Bytes),Size (MB),Category,Last Modified,Notes',
      ];
      for (const f of currentScan.topFolders) {
        lines.push(
          [
            'Top Folder',
            f.name,
            f.path,
            f.size,
            (f.size / (1024 * 1024)).toFixed(2),
            'folder',
            new Date(f.mtimeMs).toISOString(),
            `${f.fileCount} files`,
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
      for (const g of currentScan.cleanupGroups) {
        for (const item of g.items) {
          lines.push(
            [
              `Cleanup (${g.title})`,
              item.name,
              item.path,
              item.size,
              (item.size / (1024 * 1024)).toFixed(2),
              g.safety,
              new Date(item.mtimeMs).toISOString(),
              item.reason,
            ]
              .map(escapeCsvCell)
              .join(',')
          );
        }
      }
      for (const f of currentScan.largestFiles) {
        lines.push(
          [
            'Largest File',
            f.name,
            f.path,
            f.size,
            (f.size / (1024 * 1024)).toFixed(2),
            f.category,
            new Date(f.mtimeMs).toISOString(),
            f.isProtected ? f.protectedReason || 'Protected' : '',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
      await fs.promises.writeFile(save.filePath, lines.join('\r\n'), 'utf-8');
    }

    return { ok: true, filePath: save.filePath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

app.whenReady().then(() => {
  ipcMain.handle('drives:list', () => listDrives());
  ipcMain.handle('locations:quick', () => getQuickLocations());
  ipcMain.handle('dialog:pickFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a folder or drive to analyze',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });
  ipcMain.handle('scan:start', (_e, targetPath: string) => startScan(targetPath));
  ipcMain.handle('scan:cancel', () => {
    stopActiveWorker();
    mainWindow?.webContents.send('scan:cancelled');
  });
  ipcMain.handle('folder:view', (_e, folderPath: string) =>
    getFolderView(folderPath)
  );
  ipcMain.handle('items:delete', (_e, targets: DeleteTarget[], mode: 'trash' | 'permanent') =>
    deleteItems(targets, mode)
  );
  ipcMain.handle('shell:reveal', (_e, targetPath: string) => {
    shell.showItemInFolder(path.resolve(targetPath));
  });
  ipcMain.handle('shell:open', (_e, targetPath: string) =>
    shell.openPath(path.resolve(targetPath))
  );
  ipcMain.handle('clipboard:copy', (_e, targetPath: string) => {
    clipboard.writeText(targetPath);
  });
  ipcMain.handle('report:export', (_e, format: 'csv' | 'json') =>
    exportReport(format)
  );

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopActiveWorker();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
