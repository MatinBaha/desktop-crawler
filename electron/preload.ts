import { contextBridge, ipcRenderer } from 'electron';
import type {
  DeleteResult,
  DeleteTarget,
  DriveInfo,
  ExportResult,
  FolderViewResponse,
  QuickLocation,
  ScanProgress,
  ScanResult,
} from './types';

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

const api: CrawlerAPI = {
  getDrives: () => ipcRenderer.invoke('drives:list'),
  getQuickLocations: () => ipcRenderer.invoke('locations:quick'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  startScan: (targetPath) => ipcRenderer.invoke('scan:start', targetPath),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  getFolderView: (folderPath) => ipcRenderer.invoke('folder:view', folderPath),
  deleteItems: (targets, mode) =>
    ipcRenderer.invoke('items:delete', targets, mode),
  showInExplorer: (targetPath) => ipcRenderer.invoke('shell:reveal', targetPath),
  openPath: (targetPath) => ipcRenderer.invoke('shell:open', targetPath),
  copyPath: (targetPath) => ipcRenderer.invoke('clipboard:copy', targetPath),
  exportReport: (format) => ipcRenderer.invoke('report:export', format),

  onScanProgress: (cb) => {
    const handler = (_: Electron.IpcRendererEvent, progress: ScanProgress) =>
      cb(progress);
    ipcRenderer.on('scan:progress', handler);
    return () => ipcRenderer.removeListener('scan:progress', handler);
  },
  onScanComplete: (cb) => {
    const handler = (_: Electron.IpcRendererEvent, result: ScanResult) =>
      cb(result);
    ipcRenderer.on('scan:complete', handler);
    return () => ipcRenderer.removeListener('scan:complete', handler);
  },
  onScanCancelled: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('scan:cancelled', handler);
    return () => ipcRenderer.removeListener('scan:cancelled', handler);
  },
  onScanError: (cb) => {
    const handler = (_: Electron.IpcRendererEvent, message: string) =>
      cb(message);
    ipcRenderer.on('scan:error', handler);
    return () => ipcRenderer.removeListener('scan:error', handler);
  },
};

contextBridge.exposeInMainWorld('crawlerAPI', api);
