import fs from 'fs';
import path from 'path';
import { parentPort, workerData } from 'worker_threads';
import {
  CATEGORY_LIST,
  checkPathProtection,
  classifyExtension,
  getSystemFileExplanation,
  isDriveRootPath,
} from './categories';
import type {
  CategoryId,
  CleanupGroup,
  CleanupItem,
  FileEntry,
  ScanProgress,
  SkippedSample,
  SystemNoteItem,
  TreeFolderSummary,
} from './types';

interface WorkerInput {
  rootPath: string;
}

export interface CompactFolderNode {
  name: string;
  path: string;
  parentIdx: number;
  size: number;
  ownSize: number;
  fileCount: number;
  ownFiles: number;
  folderCount: number;
  mtimeMs: number;
  childrenIdx: number[];
}

interface InternalFolderNode extends CompactFolderNode {
  insideCleanupRoot: boolean;
  isSystemProtectedTree: boolean;
}

const MAX_LARGEST_FILES = 500;
const MAX_STALE_FILES = 200;
const MAX_SKIPPED_SAMPLES = 50;
const STALE_MIN_BYTES = 50 * 1024 * 1024; // 50 MB
const STALE_AGE_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
const DOWNLOAD_CLEANUP_MIN_BYTES = 20 * 1024 * 1024; // 20 MB
const NODE_MODULES_MIN_BYTES = 40 * 1024 * 1024; // 40 MB
const CACHE_FOLDER_MIN_BYTES = 20 * 1024 * 1024; // 20 MB
const TEMP_ITEM_MIN_BYTES = 1 * 1024 * 1024; // 1 MB
const CONCURRENCY = 20;
const PROGRESS_INTERVAL_MS = 120;

const DOWNLOAD_EXTS = new Set([
  '.exe',
  '.msi',
  '.msix',
  '.iso',
  '.img',
  '.dmg',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.tgz',
]);

let cancelled = false;
parentPort?.on('message', (msg: { type: string }) => {
  if (msg?.type === 'cancel') {
    cancelled = true;
  }
});

function insertTopK(
  list: FileEntry[],
  entry: FileEntry,
  maxLen: number
): void {
  if (list.length >= maxLen && entry.size <= list[list.length - 1].size) {
    return;
  }
  // Binary search insertion position (descending by size)
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid].size >= entry.size) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  list.splice(lo, 0, entry);
  if (list.length > maxLen) {
    list.length = maxLen;
  }
}

function isTempDirPath(lowerPath: string): boolean {
  return (
    lowerPath.endsWith('\\appdata\\local\\temp') ||
    lowerPath.endsWith('\\windows\\temp') ||
    /^[a-z]:\\temp$/.test(lowerPath)
  );
}

function getBrowserCacheLabel(lowerPath: string): string | null {
  const isBrowser =
    lowerPath.includes('\\google\\chrome\\user data\\') ||
    lowerPath.includes('\\microsoft\\edge\\user data\\') ||
    lowerPath.includes('\\bravesoftware\\brave-browser\\user data\\') ||
    lowerPath.includes('\\opera software\\') ||
    lowerPath.includes('\\vivaldi\\user data\\') ||
    lowerPath.includes('\\mozilla\\firefox\\profiles\\');

  if (!isBrowser) return null;
  if (
    lowerPath.endsWith('\\cache') ||
    lowerPath.endsWith('\\cache2') ||
    lowerPath.endsWith('\\code cache') ||
    lowerPath.endsWith('\\gpucache') ||
    lowerPath.endsWith('\\service worker\\cachestorage') ||
    lowerPath.endsWith('\\cache\\cache_data')
  ) {
    return 'Browser cache data (recreated automatically)';
  }
  return null;
}

function getDevCacheLabel(lowerPath: string): string | null {
  const patterns: Array<[RegExp, string]> = [
    [/\\npm-cache$/, 'npm download cache'],
    [/\\\.npm\\_cacache$/, 'npm package cache'],
    [/\\pnpm\\store$/, 'pnpm content-addressable store'],
    [/\\\.pnpm-store$/, 'pnpm package store'],
    [/\\yarn\\cache$/, 'Yarn package cache'],
    [/\\pip\\cache$/, 'pip wheel cache'],
    [/\\\.cargo\\registry\\cache$/, 'Cargo crate cache'],
    [/\\\.gradle\\caches$/, 'Gradle build cache'],
    [/\\\.nuget\\packages$/, 'NuGet package cache'],
    [/\\\.m2\\repository$/, 'Maven repository cache'],
    [/\\go\\pkg\\mod$/, 'Go module cache'],
    [/\\\.cache$/, 'Generic developer tool cache (.cache)'],
    [/\\appdata\\local\\crashdumps$/, 'Windows application crash dumps'],
    [/\\programdata\\microsoft\\windows\\wer$/, 'Windows Error Reporting logs'],
    [/\\windows\\softwaredistribution\\download$/, 'Windows Update downloaded packages'],
  ];
  for (const [rx, label] of patterns) {
    if (rx.test(lowerPath)) return label;
  }
  return null;
}

function isProtectedAppTree(lowerPath: string): boolean {
  return (
    /^[a-z]:\\windows(\\|$)/.test(lowerPath) ||
    /^[a-z]:\\program files(\\|$)/.test(lowerPath) ||
    /^[a-z]:\\program files \(x86\)(\\|$)/.test(lowerPath) ||
    /^[a-z]:\\programdata(\\|$)/.test(lowerPath) ||
    /^[a-z]:\\system volume information(\\|$)/.test(lowerPath) ||
    /^[a-z]:\\\$recycle\.bin(\\|$)/.test(lowerPath)
  );
}

function buildCompactTreeSummary(
  nodes: InternalFolderNode[],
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
    for (let i = 0; i < sortedChildrenIdx.length; i++) {
      const cIdx = sortedChildrenIdx[i];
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
        buildCompactTreeSummary(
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

async function run(): Promise<void> {
  const input = workerData as WorkerInput;
  const rootPath = path.resolve(input.rootPath);
  const startTime = Date.now();
  const isRootDrive = isDriveRootPath(rootPath);
  const now = Date.now();

  const categoryBytes: Record<CategoryId, number> = {
    video: 0,
    image: 0,
    audio: 0,
    archive: 0,
    installer: 0,
    document: 0,
    code: 0,
    database: 0,
    system: 0,
    other: 0,
  };
  const categoryCounts: Record<CategoryId, number> = {
    video: 0,
    image: 0,
    audio: 0,
    archive: 0,
    installer: 0,
    document: 0,
    code: 0,
    database: 0,
    system: 0,
    other: 0,
  };

  const largestFiles: FileEntry[] = [];
  const staleLargeFiles: FileEntry[] = [];
  const skippedSamples: SkippedSample[] = [];
  const systemItems: SystemNoteItem[] = [];
  const tempCandidateIds: Array<{ idx: number; reason: string }> = [];
  const tempFileCandidates: CleanupItem[] = [];
  const browserCacheCandidateIds: Array<{ idx: number; reason: string }> = [];
  const devCacheCandidateIds: Array<{ idx: number; reason: string }> = [];
  const nodeModulesCandidateIds: Array<{ idx: number; reason: string }> = [];
  const buildArtifactCandidateIds: Array<{ idx: number; reason: string }> = [];
  const downloadFileCandidates: CleanupItem[] = [];
  const winUpdateCandidateIds: Array<{ idx: number; reason: string }> = [];

  let scannedFiles = 0;
  let scannedFolders = 0;
  let scannedBytes = 0;
  let skippedCount = 0;
  let lastProgressAt = 0;
  let lastPath = rootPath;

  let rootMtime = now;
  try {
    const rs = await fs.promises.lstat(rootPath);
    rootMtime = rs.mtimeMs;
  } catch {
    // keep default
  }

  const rootLower = rootPath.toLowerCase();
  const nodes: InternalFolderNode[] = [
    {
      name: isRootDrive ? rootPath : path.basename(rootPath) || rootPath,
      path: rootPath,
      parentIdx: -1,
      size: 0,
      ownSize: 0,
      fileCount: 0,
      ownFiles: 0,
      folderCount: 0,
      mtimeMs: rootMtime,
      childrenIdx: [],
      insideCleanupRoot: false,
      isSystemProtectedTree: isProtectedAppTree(rootLower),
    },
  ];

  // Work queue of node indices to read
  const queue: number[] = [0];
  let qHead = 0;

  function recordSkip(targetPath: string, err: unknown): void {
    skippedCount++;
    if (skippedSamples.length < MAX_SKIPPED_SAMPLES) {
      const code =
        (err as NodeJS.ErrnoException)?.code || 'ERR';
      skippedSamples.push({ path: targetPath, code });
    }
  }

  function maybePostProgress(force = false): void {
    const t = Date.now();
    if (!force && t - lastProgressAt < PROGRESS_INTERVAL_MS) return;
    lastProgressAt = t;
    const progress: ScanProgress = {
      phase: 'scanning',
      scannedFiles,
      scannedFolders,
      scannedBytes,
      skippedCount,
      currentPath: lastPath,
      elapsedMs: t - startTime,
    };
    parentPort?.postMessage({ type: 'progress', progress });
  }

  const workerPromises: Promise<void>[] = [];
  let activeWorkers = 0;
  let resolveDone!: () => void;
  const donePromise = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  async function processDir(nodeIdx: number): Promise<void> {
    if (cancelled) return;
    const node = nodes[nodeIdx];
    lastPath = node.path;
    scannedFolders++;

    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(node.path, { withFileTypes: true });
    } catch (err) {
      recordSkip(node.path, err);
      return;
    }

    const dirLower = node.path.toLowerCase().replace(/\\+$/, '');
    const isDownloadsDir =
      dirLower.endsWith('\\downloads') && !node.isSystemProtectedTree;
    const isTempDir = isTempDirPath(dirLower);

    // Quick sibling presence check for smart dev artifact matching
    let hasCargoToml = false;
    let hasPackageJson = false;
    if (!node.isSystemProtectedTree && !node.insideCleanupRoot) {
      for (const e of entries) {
        if (!e.isFile()) continue;
        const n = e.name.toLowerCase();
        if (n === 'cargo.toml') hasCargoToml = true;
        else if (n === 'package.json') hasPackageJson = true;
      }
    }

    const fileEntriesToStat: fs.Dirent[] = [];

    for (const entry of entries) {
      if (cancelled) return;
      const fullPath = path.join(node.path, entry.name);

      // Skip symlinks and Windows junctions to avoid double-counting or loops
      if (entry.isSymbolicLink()) {
        continue;
      }

      if (entry.isDirectory()) {
        const childLower = fullPath.toLowerCase().replace(/\\+$/, '');
        const entryNameLower = entry.name.toLowerCase();

        // Check system root directory note (e.g. $Recycle.Bin, System Volume Information)
        if (isRootDrive && nodeIdx === 0) {
          const sysInfo = getSystemFileExplanation(entryNameLower);
          if (sysInfo && (entryNameLower === '$recycle.bin' || entryNameLower === 'system volume information')) {
            // We'll update its final size after bottom-up aggregation
          }
        }

        let childMtime = now;
        // Skip extra lstat on every directory for massive speed boost on HDDs/SSDs;
        // use parent's or stat only notable cleanup folders
        let isCleanupHere = node.insideCleanupRoot;
        const childIdx = nodes.length;

        if (!isCleanupHere) {
          const browserLabel = getBrowserCacheLabel(childLower);
          const devLabel = getDevCacheLabel(childLower);

          if (isTempDir) {
            tempCandidateIds.push({
              idx: childIdx,
              reason: 'Temporary folder left behind by Windows or apps.',
            });
            isCleanupHere = true;
          } else if (browserLabel) {
            browserCacheCandidateIds.push({ idx: childIdx, reason: browserLabel });
            isCleanupHere = true;
          } else if (devLabel) {
            if (childLower.endsWith('\\windows\\softwaredistribution\\download')) {
              winUpdateCandidateIds.push({ idx: childIdx, reason: devLabel });
            } else {
              devCacheCandidateIds.push({ idx: childIdx, reason: devLabel });
            }
            isCleanupHere = true;
          } else if (entryNameLower === 'node_modules' && !node.isSystemProtectedTree) {
            nodeModulesCandidateIds.push({
              idx: childIdx,
              reason: hasPackageJson
                ? 'Node.js dependencies (restore anytime with "npm install").'
                : 'Node.js dependencies folder.',
            });
            isCleanupHere = true;
          } else if (entryNameLower === 'target' && hasCargoToml && !node.isSystemProtectedTree) {
            buildArtifactCandidateIds.push({
              idx: childIdx,
              reason: 'Rust build output folder (rebuilt with "cargo build").',
            });
            isCleanupHere = true;
          } else if (
            (entryNameLower === '.venv' || entryNameLower === 'venv') &&
            !node.isSystemProtectedTree
          ) {
            // Verify pyvenv.cfg exists inside to avoid false positives
            try {
              await fs.promises.access(path.join(fullPath, 'pyvenv.cfg'));
              buildArtifactCandidateIds.push({
                idx: childIdx,
                reason: 'Python virtual environment folder.',
              });
              isCleanupHere = true;
            } catch {
              // not a python venv
            }
          }
        }

        if (isCleanupHere && !node.insideCleanupRoot) {
          try {
            const st = await fs.promises.lstat(fullPath);
            childMtime = st.mtimeMs;
          } catch {
            // ignore
          }
        }

        const childNode: InternalFolderNode = {
          name: entry.name,
          path: fullPath,
          parentIdx: nodeIdx,
          size: 0,
          ownSize: 0,
          fileCount: 0,
          ownFiles: 0,
          folderCount: 0,
          mtimeMs: childMtime,
          childrenIdx: [],
          insideCleanupRoot: isCleanupHere,
          isSystemProtectedTree:
            node.isSystemProtectedTree || isProtectedAppTree(childLower),
        };
        nodes.push(childNode);
        node.childrenIdx.push(childIdx);
        queue.push(childIdx);
      } else if (entry.isFile()) {
        fileEntriesToStat.push(entry);
      }
    }

    // Stat files in small parallel chunks to balance speed & descriptor usage
    const CHUNK = 32;
    for (let i = 0; i < fileEntriesToStat.length; i += CHUNK) {
      if (cancelled) return;
      const slice = fileEntriesToStat.slice(i, i + CHUNK);
      const stats = await Promise.all(
        slice.map(async (entry) => {
          const fullPath = path.join(node.path, entry.name);
          try {
            const st = await fs.promises.lstat(fullPath);
            if (st.isSymbolicLink()) return null;
            return { entry, fullPath, size: st.size, mtimeMs: st.mtimeMs };
          } catch (err) {
            recordSkip(fullPath, err);
            return null;
          }
        })
      );

      for (const item of stats) {
        if (!item) continue;
        const { entry, fullPath, size, mtimeMs } = item;
        const ext = path.extname(entry.name).toLowerCase();
        const category = classifyExtension(ext, fullPath);

        node.ownSize += size;
        node.ownFiles++;
        scannedFiles++;
        scannedBytes += size;
        categoryBytes[category] += size;
        categoryCounts[category]++;

        if (mtimeMs > node.mtimeMs) {
          node.mtimeMs = mtimeMs;
        }

        // System root files like hiberfil.sys / pagefile.sys
        if (isRootDrive && nodeIdx === 0) {
          const sysNote = getSystemFileExplanation(entry.name);
          if (sysNote) {
            systemItems.push({
              name: entry.name,
              path: fullPath,
              size,
              explanation: sysNote.explanation,
              howToManage: sysNote.howToManage,
            });
          }
        }

        const prot = checkPathProtection(fullPath);
        const fileObj: FileEntry = {
          name: entry.name,
          path: fullPath,
          size,
          ext,
          category,
          mtimeMs,
          isProtected: prot.protected,
          protectedReason: prot.reason,
        };

        insertTopK(largestFiles, fileObj, MAX_LARGEST_FILES);

        if (
          !node.isSystemProtectedTree &&
          !prot.protected &&
          size >= STALE_MIN_BYTES &&
          now - mtimeMs >= STALE_AGE_MS
        ) {
          insertTopK(staleLargeFiles, fileObj, MAX_STALE_FILES);
        }

        if (isTempDir && size >= TEMP_ITEM_MIN_BYTES) {
          tempFileCandidates.push({
            id: fullPath,
            name: entry.name,
            path: fullPath,
            size,
            fileCount: 1,
            isDir: false,
            mtimeMs,
            reason: 'Temporary file left behind by Windows or apps.',
          });
        } else if (
          isDownloadsDir &&
          size >= DOWNLOAD_CLEANUP_MIN_BYTES &&
          DOWNLOAD_EXTS.has(ext)
        ) {
          downloadFileCandidates.push({
            id: fullPath,
            name: entry.name,
            path: fullPath,
            size,
            fileCount: 1,
            isDir: false,
            mtimeMs,
            reason:
              ext === '.iso' || ext === '.img'
                ? 'Disk image sitting in Downloads.'
                : ext === '.exe' || ext === '.msi' || ext === '.msix'
                  ? 'Installer left in Downloads after setup.'
                  : 'Large archive sitting in Downloads.',
          });
        }
      }
    }

    maybePostProgress(false);
  }

  function schedule(): void {
    while (activeWorkers < CONCURRENCY && qHead < queue.length && !cancelled) {
      const idx = queue[qHead++];
      activeWorkers++;
      const p = processDir(idx).finally(() => {
        activeWorkers--;
        if (cancelled || (qHead >= queue.length && activeWorkers === 0)) {
          resolveDone();
        } else {
          schedule();
        }
      });
      workerPromises.push(p);
    }
    if (cancelled || (qHead >= queue.length && activeWorkers === 0)) {
      resolveDone();
    }
  }

  schedule();
  await donePromise;

  if (cancelled) {
    parentPort?.postMessage({ type: 'cancelled' });
    return;
  }

  parentPort?.postMessage({
    type: 'progress',
    progress: {
      phase: 'finalizing',
      scannedFiles,
      scannedFolders,
      scannedBytes,
      skippedCount,
      currentPath: 'Aggregating folder sizes & building report…',
      elapsedMs: Date.now() - startTime,
    } satisfies ScanProgress,
  });

  // Bottom-up aggregation (reverse BFS order guarantees children before parents)
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    n.size += n.ownSize;
    n.fileCount += n.ownFiles;
    if (n.parentIdx >= 0) {
      const parent = nodes[n.parentIdx];
      parent.size += n.size;
      parent.fileCount += n.fileCount;
      parent.folderCount += n.folderCount + 1;
      if (n.mtimeMs > parent.mtimeMs) {
        parent.mtimeMs = n.mtimeMs;
      }
    }
  }

  // Record root-level system folders ($Recycle.Bin, System Volume Information)
  if (isRootDrive) {
    for (const cIdx of nodes[0].childrenIdx) {
      const child = nodes[cIdx];
      const sysNote = getSystemFileExplanation(child.name);
      if (sysNote && !systemItems.some((s) => s.path.toLowerCase() === child.path.toLowerCase())) {
        systemItems.push({
          name: child.name,
          path: child.path,
          size: child.size,
          explanation: sysNote.explanation,
          howToManage: sysNote.howToManage,
        });
      }
    }
  }
  systemItems.sort((a, b) => b.size - a.size);

  // Build cleanup groups
  const mapNodesToCleanupItems = (
    refs: Array<{ idx: number; reason: string }>,
    minBytes: number
  ): CleanupItem[] =>
    refs
      .map((r) => ({ n: nodes[r.idx], reason: r.reason }))
      .filter((x) => x.n.size >= minBytes)
      .sort((a, b) => b.n.size - a.n.size)
      .map((x) => ({
        id: x.n.path,
        name: x.n.name,
        path: x.n.path,
        size: x.n.size,
        fileCount: x.n.fileCount,
        isDir: true,
        mtimeMs: x.n.mtimeMs,
        reason: x.reason,
      }));

  const tempItems = [
    ...mapNodesToCleanupItems(tempCandidateIds, TEMP_ITEM_MIN_BYTES),
    ...tempFileCandidates,
  ].sort((a, b) => b.size - a.size);

  const browserItems = mapNodesToCleanupItems(
    browserCacheCandidateIds,
    CACHE_FOLDER_MIN_BYTES
  );
  const devCacheItems = mapNodesToCleanupItems(
    devCacheCandidateIds,
    CACHE_FOLDER_MIN_BYTES
  );
  const winUpdateItems = mapNodesToCleanupItems(
    winUpdateCandidateIds,
    CACHE_FOLDER_MIN_BYTES
  );
  const nodeModuleItems = mapNodesToCleanupItems(
    nodeModulesCandidateIds,
    NODE_MODULES_MIN_BYTES
  );
  const buildArtifactItems = mapNodesToCleanupItems(
    buildArtifactCandidateIds,
    NODE_MODULES_MIN_BYTES
  );
  const downloadItems = [...downloadFileCandidates].sort(
    (a, b) => b.size - a.size
  );

  const makeGroup = (
    id: string,
    title: string,
    safety: CleanupGroup['safety'],
    description: string,
    tip: string,
    items: CleanupItem[]
  ): CleanupGroup | null => {
    if (items.length === 0) return null;
    return {
      id,
      title,
      safety,
      description,
      tip,
      totalSize: items.reduce((sum, it) => sum + it.size, 0),
      itemCount: items.length,
      items: items.slice(0, 150),
    };
  };

  const cleanupGroups: CleanupGroup[] = [
    makeGroup(
      'temp',
      'Temporary Files',
      'safe',
      'Leftover files and subfolders inside Windows and user Temp directories.',
      'Moving these to Recycle Bin is safe; skip any file currently locked by a running app.',
      tempItems
    ),
    makeGroup(
      'browser-cache',
      'Browser Caches',
      'safe',
      'Cached web assets from Chrome, Edge, Brave, Opera, Vivaldi, or Firefox.',
      'Clearing browser caches does not remove passwords, bookmarks, or history.',
      browserItems
    ),
    makeGroup(
      'dev-cache',
      'Package & Tool Caches',
      'safe',
      'Downloaded package archives and caches (npm, pnpm, yarn, pip, Cargo, Gradle, NuGet, Maven, Go, crash dumps).',
      'Packages are re-downloaded automatically when needed by your projects.',
      devCacheItems
    ),
    makeGroup(
      'win-update',
      'Windows Update Download Cache',
      'safe',
      'Downloaded update installers stored in SoftwareDistribution\\Download.',
      'Windows Disk Cleanup can also clear these safely if access is denied.',
      winUpdateItems
    ),
    makeGroup(
      'downloads',
      'Old Installers & Archives in Downloads',
      'review',
      'Installers (.exe, .msi, .iso) and compressed archives ≥ 20 MB sitting in Downloads.',
      'Check if you already installed or extracted them before removing.',
      downloadItems
    ),
    makeGroup(
      'node-modules',
      'Large node_modules Folders',
      'review',
      'JavaScript dependency trees ≥ 40 MB found in your projects.',
      'Remove folders for inactive projects and run "npm install" later if you need them again.',
      nodeModuleItems
    ),
    makeGroup(
      'build-artifacts',
      'Project Build & Environment Folders',
      'review',
      'Large Rust target folders and Python virtual environments (≥ 40 MB).',
      'These can be rebuilt from source or lockfiles when you resume work on the project.',
      buildArtifactItems
    ),
  ].filter((g): g is CleanupGroup => g !== null);

  const categories = CATEGORY_LIST.map((meta) => ({
    ...meta,
    size: categoryBytes[meta.id],
    count: categoryCounts[meta.id],
  })).sort((a, b) => b.size - a.size);

  const rootNode = buildCompactTreeSummary(nodes, 0, scannedBytes, 0, 4, 24);
  const topFolders = [...nodes[0].childrenIdx]
    .sort((a, b) => nodes[b].size - nodes[a].size)
    .slice(0, 15)
    .map((idx) => {
      const n = nodes[idx];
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

  // Strip internal flags before sending to main thread
  const compactNodes: CompactFolderNode[] = nodes.map((n) => ({
    name: n.name,
    path: n.path,
    parentIdx: n.parentIdx,
    size: n.size,
    ownSize: n.ownSize,
    fileCount: n.fileCount,
    ownFiles: n.ownFiles,
    folderCount: n.folderCount,
    mtimeMs: n.mtimeMs,
    childrenIdx: n.childrenIdx,
  }));

  parentPort?.postMessage({
    type: 'complete',
    payload: {
      rootPath,
      isDriveRoot: isRootDrive,
      scanDurationMs: Date.now() - startTime,
      totalBytes: scannedBytes,
      totalFiles: scannedFiles,
      totalFolders: Math.max(0, nodes.length - 1),
      skippedCount,
      skippedSamples,
      categories,
      topFolders,
      rootNode,
      largestFiles,
      staleLargeFiles,
      cleanupGroups,
      systemItems,
      compactNodes,
    },
  });
}

run().catch((err) => {
  parentPort?.postMessage({
    type: 'error',
    error: err instanceof Error ? err.message : String(err),
  });
});
