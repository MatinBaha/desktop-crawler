export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const k = 1024;
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(k))
  );
  const val = bytes / Math.pow(k, i);
  if (i === 0) return `${Math.round(val)} B`;
  const precision = val >= 100 ? 0 : val >= 10 ? Math.min(1, decimals) : decimals;
  return `${val.toFixed(precision)} ${units[i]}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

export function formatPercent(part: number, total: number): string {
  if (total <= 0 || part <= 0) return '0%';
  const pct = (part / total) * 100;
  if (pct < 0.1) return '<0.1%';
  if (pct >= 10) return `${pct.toFixed(0)}%`;
  return `${pct.toFixed(1)}%`;
}

export function formatRelativeDate(mtimeMs: number): string {
  if (!mtimeMs) return '—';
  const diffMs = Date.now() - mtimeMs;
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} s`;
  const m = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${m}m ${rem}s`;
}

export function getParentDir(p: string): string {
  const cleaned = p.replace(/\\+$/, '');
  const idx = cleaned.lastIndexOf('\\');
  if (idx <= 0) return cleaned;
  return cleaned.slice(0, idx + 1);
}

export function splitBreadcrumbs(
  targetPath: string,
  rootPath: string
): Array<{ label: string; path: string }> {
  const normRoot = rootPath.replace(/\\+$/, '');
  const normTarget = targetPath.replace(/\\+$/, '');
  const result: Array<{ label: string; path: string }> = [
    { label: normRoot.length === 2 ? `${normRoot}\\` : normRoot, path: rootPath },
  ];

  if (normTarget.toLowerCase() === normRoot.toLowerCase()) {
    return result;
  }

  const prefix = normRoot.toLowerCase() + '\\';
  if (normTarget.toLowerCase().startsWith(prefix)) {
    const rest = normTarget.slice(prefix.length).split('\\').filter(Boolean);
    let acc = normRoot;
    for (const part of rest) {
      acc = `${acc}\\${part}`;
      result.push({ label: part, path: acc });
    }
    return result;
  }

  // Outside root fallback
  const parts = normTarget.split('\\').filter(Boolean);
  let acc = '';
  for (let i = 0; i < parts.length; i++) {
    acc = i === 0 ? `${parts[0]}\\` : `${acc.replace(/\\+$/, '')}\\${parts[i]}`;
    result.push({ label: i === 0 ? `${parts[0]}\\` : parts[i], path: acc });
  }
  return result;
}

export function shortenMiddle(str: string, maxLen = 68): string {
  if (str.length <= maxLen) return str;
  const keep = Math.floor((maxLen - 1) / 2);
  return `${str.slice(0, keep)}…${str.slice(str.length - keep)}`;
}

export interface TreemapInput {
  id: string;
  label: string;
  path: string;
  size: number;
  color: string;
  subtitle?: string;
}

export interface TreemapRect extends TreemapInput {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Simple binary slice-and-dice squarified-ish treemap layout (0..100 coordinates)
export function layoutTreemap(
  items: TreemapInput[],
  x = 0,
  y = 0,
  w = 100,
  h = 100
): TreemapRect[] {
  const valid = items.filter((it) => it.size > 0).sort((a, b) => b.size - a.size);
  if (valid.length === 0) return [];
  const total = valid.reduce((s, it) => s + it.size, 0);
  if (total <= 0) return [];

  if (valid.length === 1) {
    return [{ ...valid[0], x, y, w, h }];
  }

  // Split into two balanced halves by cumulative size
  let halfSum = 0;
  let splitIdx = 1;
  const target = total / 2;
  for (let i = 0; i < valid.length - 1; i++) {
    halfSum += valid[i].size;
    splitIdx = i + 1;
    if (halfSum >= target) break;
  }

  const first = valid.slice(0, splitIdx);
  const second = valid.slice(splitIdx);
  const firstRatio =
    first.reduce((s, it) => s + it.size, 0) / total;

  // Split along longer visual side to keep rectangles close to square
  // Multiply width by 1.8 aspect ratio hint for typical wide container
  const horizontal = w * 1.8 >= h;
  if (horizontal) {
    const w1 = w * firstRatio;
    return [
      ...layoutTreemap(first, x, y, w1, h),
      ...layoutTreemap(second, x + w1, y, w - w1, h),
    ];
  }
  const h1 = h * firstRatio;
  return [
    ...layoutTreemap(first, x, y, w, h1),
    ...layoutTreemap(second, x, y + h1, w, h - h1),
  ];
}
