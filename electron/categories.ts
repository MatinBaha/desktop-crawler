import path from 'path';
import type { CategoryId, CategoryMeta } from './types';

export const CATEGORY_LIST: CategoryMeta[] = [
  {
    id: 'video',
    label: 'Videos',
    color: '#60a5fa',
    description: 'Movies, screen recordings, clips (.mp4, .mkv, .mov, .avi)',
  },
  {
    id: 'archive',
    label: 'Archives',
    color: '#f59e0b',
    description: 'Compressed backups & packages (.zip, .rar, .7z, .tar, .gz)',
  },
  {
    id: 'installer',
    label: 'Installers & Disk Images',
    color: '#f87171',
    description: 'Setup executables & ISO images (.exe, .msi, .iso, .dmg, .img)',
  },
  {
    id: 'database',
    label: 'VMs, Models & Databases',
    color: '#c084fc',
    description: 'Virtual disks, AI weights, DBs (.vhdx, .vmdk, .gguf, .bin, .db)',
  },
  {
    id: 'code',
    label: 'Dev & Libraries',
    color: '#2dd4bf',
    description: 'Packages, binaries, builds (.dll, .pdb, .js, .node, .lib, .jar)',
  },
  {
    id: 'image',
    label: 'Images & Graphics',
    color: '#34d399',
    description: 'Photos, screenshots, design files (.jpg, .png, .psd, .raw, .webp)',
  },
  {
    id: 'audio',
    label: 'Audio',
    color: '#fb7185',
    description: 'Music, podcasts, recordings (.mp3, .flac, .wav, .m4a)',
  },
  {
    id: 'document',
    label: 'Documents',
    color: '#38bdf8',
    description: 'PDFs, Office files, ebooks, notes (.pdf, .docx, .xlsx, .pptx)',
  },
  {
    id: 'system',
    label: 'System & Cache',
    color: '#94a3b8',
    description: 'OS files, logs, dumps, temp caches (.sys, .log, .tmp, .dmp, .cab)',
  },
  {
    id: 'other',
    label: 'Other',
    color: '#64748b',
    description: 'All remaining file types and extensionless data',
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = CATEGORY_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CategoryId, CategoryMeta>
);

const EXT_TO_CATEGORY: Record<string, CategoryId> = {
  // Video
  '.mp4': 'video',
  '.mkv': 'video',
  '.mov': 'video',
  '.avi': 'video',
  '.wmv': 'video',
  '.webm': 'video',
  '.flv': 'video',
  '.m4v': 'video',
  '.mpg': 'video',
  '.mpeg': 'video',
  '.ts': 'video',
  '.m2ts': 'video',
  '.vob': 'video',
  // Image
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.gif': 'image',
  '.webp': 'image',
  '.bmp': 'image',
  '.tiff': 'image',
  '.tif': 'image',
  '.heic': 'image',
  '.heif': 'image',
  '.svg': 'image',
  '.ico': 'image',
  '.psd': 'image',
  '.ai': 'image',
  '.raw': 'image',
  '.cr2': 'image',
  '.nef': 'image',
  '.arw': 'image',
  '.dng': 'image',
  '.exr': 'image',
  // Audio
  '.mp3': 'audio',
  '.wav': 'audio',
  '.flac': 'audio',
  '.aac': 'audio',
  '.m4a': 'audio',
  '.ogg': 'audio',
  '.opus': 'audio',
  '.wma': 'audio',
  '.aiff': 'audio',
  // Archive
  '.zip': 'archive',
  '.rar': 'archive',
  '.7z': 'archive',
  '.tar': 'archive',
  '.gz': 'archive',
  '.tgz': 'archive',
  '.bz2': 'archive',
  '.xz': 'archive',
  '.zst': 'archive',
  '.bz': 'archive',
  '.cab': 'archive',
  '.nupkg': 'archive',
  '.whl': 'archive',
  // Installer / Disk Images
  '.exe': 'installer',
  '.msi': 'installer',
  '.msix': 'installer',
  '.appx': 'installer',
  '.iso': 'installer',
  '.img': 'installer',
  '.dmg': 'installer',
  '.esd': 'installer',
  '.wim': 'installer',
  '.apk': 'installer',
  '.setup': 'installer',
  // Document
  '.pdf': 'document',
  '.doc': 'document',
  '.docx': 'document',
  '.xls': 'document',
  '.xlsx': 'document',
  '.ppt': 'document',
  '.pptx': 'document',
  '.odt': 'document',
  '.ods': 'document',
  '.odp': 'document',
  '.txt': 'document',
  '.md': 'document',
  '.rtf': 'document',
  '.csv': 'document',
  '.epub': 'document',
  '.mobi': 'document',
  '.one': 'document',
  // Database / VM / ML models
  '.vhdx': 'database',
  '.vhd': 'database',
  '.vmdk': 'database',
  '.vdi': 'database',
  '.qcow2': 'database',
  '.ova': 'database',
  '.db': 'database',
  '.sqlite': 'database',
  '.sqlite3': 'database',
  '.mdb': 'database',
  '.accdb': 'database',
  '.sql': 'database',
  '.bak': 'database',
  '.gguf': 'database',
  '.safetensors': 'database',
  '.pt': 'database',
  '.pth': 'database',
  '.onnx': 'database',
  '.ckpt': 'database',
  '.bin': 'database',
  '.pak': 'database',
  // Code & Dev / Runtime binaries
  '.dll': 'code',
  '.so': 'code',
  '.dylib': 'code',
  '.lib': 'code',
  '.pdb': 'code',
  '.obj': 'code',
  '.o': 'code',
  '.a': 'code',
  '.class': 'code',
  '.jar': 'code',
  '.war': 'code',
  '.pyc': 'code',
  '.pyd': 'code',
  '.node': 'code',
  '.wasm': 'code',
  '.js': 'code',
  '.mjs': 'code',
  '.cjs': 'code',
  '.jsx': 'code',
  '.tsx': 'code',
  '.json': 'code',
  '.map': 'code',
  '.xml': 'code',
  '.yaml': 'code',
  '.yml': 'code',
  '.toml': 'code',
  '.py': 'code',
  '.rs': 'code',
  '.go': 'code',
  '.cs': 'code',
  '.cpp': 'code',
  '.c': 'code',
  '.h': 'code',
  '.hpp': 'code',
  '.java': 'code',
  '.kt': 'code',
  '.html': 'code',
  '.css': 'code',
  '.scss': 'code',
  // System / Temp / Logs
  '.sys': 'system',
  '.tmp': 'system',
  '.temp': 'system',
  '.log': 'system',
  '.dmp': 'system',
  '.etl': 'system',
  '.evtx': 'system',
  '.cat': 'system',
  '.dat': 'system',
  '.reg': 'system',
  '.old': 'system',
  '.chk': 'system',
  '.swp': 'system',
  '.lock': 'system',
  '.cache': 'system',
};

export function classifyExtension(ext: string, filePath?: string): CategoryId {
  const lower = ext.toLowerCase();
  if (lower === '.ts') {
    // Disambiguate TypeScript source files vs MPEG-TS video clips by path
    if (filePath && /video|movie|record|capture|media|obs|clip/i.test(filePath)) {
      return 'video';
    }
    return 'code';
  }
  return EXT_TO_CATEGORY[lower] ?? 'other';
}

export function normalizeWinPath(p: string): string {
  return path.resolve(p).replace(/\//g, '\\').toLowerCase();
}

export interface ProtectionCheck {
  protected: boolean;
  reason?: string;
}

const PROTECTED_EXACT_ROOT_FILES = new Set([
  'hiberfil.sys',
  'pagefile.sys',
  'swapfile.sys',
  'bootmgr',
  'bootnxt',
  'ntldr',
]);

export function checkPathProtection(targetPath: string): ProtectionCheck {
  const normalized = normalizeWinPath(targetPath);
  const trimmed = normalized.replace(/\\+$/, '');

  // Drive root like c:
  if (/^[a-z]:$/.test(trimmed)) {
    return { protected: true, reason: 'Drive root cannot be deleted.' };
  }

  // System files on drive root
  const baseName = path.basename(trimmed);
  if (/^[a-z]:\\[^\\]+$/.test(trimmed) && PROTECTED_EXACT_ROOT_FILES.has(baseName)) {
    return {
      protected: true,
      reason: 'Windows system memory/boot file. Manage via Windows settings instead.',
    };
  }

  // System root folders
  const criticalDirs = [
    /^([a-z]:)\\windows$/,
    /^([a-z]:)\\windows\\system32/,
    /^([a-z]:)\\windows\\syswow64/,
    /^([a-z]:)\\windows\\winsxs/,
    /^([a-z]:)\\windows\\boot/,
    /^([a-z]:)\\windows\\servicing/,
    /^([a-z]:)\\program files$/,
    /^([a-z]:)\\program files \(x86\)$/,
    /^([a-z]:)\\programdata$/,
    /^([a-z]:)\\users$/,
    /^([a-z]:)\\system volume information/,
    /^([a-z]:)\\\$recycle\.bin$/,
    /^([a-z]:)\\recovery/,
    /^([a-z]:)\\boot/,
    /^([a-z]:)\\efi/,
  ];

  for (const rx of criticalDirs) {
    if (rx.test(trimmed)) {
      return {
        protected: true,
        reason: 'Critical Windows OS path protected from deletion.',
      };
    }
  }

  // User profile root (e.g. C:\Users\Name)
  if (/^[a-z]:\\users\\[^\\]+$/.test(trimmed)) {
    return {
      protected: true,
      reason: 'User profile root folder cannot be deleted directly.',
    };
  }

  return { protected: false };
}

export function getSystemFileExplanation(fileName: string): {
  explanation: string;
  howToManage: string;
} | null {
  const lower = fileName.toLowerCase();
  if (lower === 'hiberfil.sys') {
    return {
      explanation:
        'Hibernation & Fast Startup image file. Windows reserves a large fraction of your RAM size here.',
      howToManage:
        'If you never hibernate, run "powercfg /h off" in an Administrator terminal to safely reclaim this space.',
    };
  }
  if (lower === 'pagefile.sys') {
    return {
      explanation:
        'Windows virtual memory paging file used when RAM fills up.',
      howToManage:
        'Managed automatically by Windows. Adjust only in System Properties → Performance → Virtual Memory.',
    };
  }
  if (lower === 'swapfile.sys') {
    return {
      explanation: 'Virtual memory swap file used by modern Windows apps.',
      howToManage: 'Managed automatically by Windows (usually small, 16–256 MB).',
    };
  }
  if (lower === '$recycle.bin') {
    return {
      explanation: 'Files waiting in the Windows Recycle Bin across accounts.',
      howToManage: 'Right-click Recycle Bin on your Desktop and choose "Empty Recycle Bin".',
    };
  }
  if (lower === 'system volume information') {
    return {
      explanation: 'Windows System Restore points and Volume Shadow Copy snapshots.',
      howToManage:
        'Open "Create a restore point" → Configure to limit disk usage or delete old restore points.',
    };
  }
  return null;
}

export function isDriveRootPath(p: string): boolean {
  const resolved = path.resolve(p);
  return /^[a-zA-Z]:\\?$/.test(resolved);
}
