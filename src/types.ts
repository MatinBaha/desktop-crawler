export type CategoryId =
  | 'video'
  | 'image'
  | 'audio'
  | 'archive'
  | 'installer'
  | 'document'
  | 'code'
  | 'database'
  | 'system'
  | 'other';

export interface CategoryStat {
  id: CategoryId;
  label: string;
  color: string;
  description: string;
  size: number;
  count: number;
}

export interface DriveInfo {
  mount: string;
  label: string;
  filesystem: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  driveType: string;
}

export interface QuickLocation {
  id: string;
  label: string;
  path: string;
  description: string;
}

export interface FileEntry {
  name: string;
  path: string;
  size: number;
  ext: string;
  category: CategoryId;
  mtimeMs: number;
  isProtected?: boolean;
  protectedReason?: string;
}

export interface TreeFolderSummary {
  name: string;
  path: string;
  size: number;
  fileCount: number;
  folderCount: number;
  mtimeMs: number;
  children: TreeFolderSummary[];
  hasMoreChildren?: boolean;
}

export interface FolderEntryView {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  fileCount: number;
  folderCount: number;
  ext: string;
  category: CategoryId;
  mtimeMs: number;
  isProtected: boolean;
  protectedReason?: string;
  isSymlink?: boolean;
}

export interface FolderViewResponse {
  path: string;
  parentPath: string | null;
  totalSize: number;
  fileCount: number;
  folderCount: number;
  entries: FolderEntryView[];
  unreadableCount: number;
}

export type CleanupSafety = 'safe' | 'review' | 'system';

export interface CleanupItem {
  id: string;
  name: string;
  path: string;
  size: number;
  fileCount: number;
  isDir: boolean;
  mtimeMs: number;
  reason: string;
}

export interface CleanupGroup {
  id: string;
  title: string;
  safety: CleanupSafety;
  description: string;
  tip: string;
  totalSize: number;
  itemCount: number;
  items: CleanupItem[];
}

export interface SystemNoteItem {
  name: string;
  path: string;
  size: number;
  explanation: string;
  howToManage: string;
}

export interface SkippedSample {
  path: string;
  code: string;
}

export interface ScanProgress {
  phase: 'scanning' | 'finalizing';
  scannedFiles: number;
  scannedFolders: number;
  scannedBytes: number;
  skippedCount: number;
  currentPath: string;
  elapsedMs: number;
}

export interface ScanResult {
  scanId: string;
  rootPath: string;
  isDriveRoot: boolean;
  scannedAt: number;
  scanDurationMs: number;
  totalBytes: number;
  totalFiles: number;
  totalFolders: number;
  skippedCount: number;
  skippedSamples: SkippedSample[];
  driveInfo: DriveInfo | null;
  unaccountedBytes: number;
  categories: CategoryStat[];
  topFolders: TreeFolderSummary[];
  rootNode: TreeFolderSummary;
  largestFiles: FileEntry[];
  staleLargeFiles: FileEntry[];
  cleanupGroups: CleanupGroup[];
  systemItems: SystemNoteItem[];
  reclaimableSafeBytes: number;
  reclaimableReviewBytes: number;
}

export interface DeleteTarget {
  path: string;
  isDir: boolean;
}

export interface DeleteResultItem {
  path: string;
  ok: boolean;
  freedBytes: number;
  error?: string;
}

export interface DeleteResult {
  mode: 'trash' | 'permanent';
  results: DeleteResultItem[];
  totalFreedBytes: number;
  updatedScan: ScanResult | null;
}

export interface ExportResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  error?: string;
}

export interface CrawlerAPI {
  getDrives: () => Promise<DriveInfo[]>;
  getQuickLocations: () => Promise<QuickLocation[]>;
  pickFolder: () => Promise<string | null>;
  startScan: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  cancelScan: () => Promise<void>;
  getFolderView: (folderPath: string) => Promise<FolderViewResponse>;
  deleteItems: (
    targets: DeleteTarget[],
    mode: 'trash' | 'permanent'
  ) => Promise<DeleteResult>;
  showInExplorer: (targetPath: string) => Promise<void>;
  openPath: (targetPath: string) => Promise<string>;
  copyPath: (targetPath: string) => Promise<void>;
  exportReport: (format: 'csv' | 'json') => Promise<ExportResult>;
  onScanProgress: (cb: (progress: ScanProgress) => void) => () => void;
  onScanComplete: (cb: (result: ScanResult) => void) => () => void;
  onScanCancelled: (cb: () => void) => () => void;
  onScanError: (cb: (message: string) => void) => () => void;
}

declare global {
  interface Window {
    crawlerAPI: CrawlerAPI;
  }
}
