# Desktop Crawler

A lightweight Windows disk space analyzer and safe cleanup desktop app built with **Electron**, **React**, **TypeScript**, and **Vite**.

It helps you figure out exactly where your disk space went and safely reclaim gigabytes you no longer need.

## Features

- **Drive & Folder Picker**: Displays all Windows drives with used/free space bars, plus quick shortcuts for User Profile, Downloads, AppData, Desktop, or any custom folder.
- **Fast Background Scanner**: Runs in a Node.js `worker_threads` worker with bounded concurrency so the UI stays responsive. Skips symlinks/junctions to avoid double-counting and gracefully skips permission-denied paths.
- **Overview**: Plain-English summary, drive breakdown showing **Scanned files vs. Protected / OS reserved space**, interactive proportional treemap, largest folders, clickable file-type categories, and explanations for Windows system files (`hiberfil.sys`, `pagefile.sys`, `swapfile.sys`, `$Recycle.Bin`, `System Volume Information`).
- **Browse**: Drill down into any folder with breadcrumbs, sortable table, `% of parent` bar, search filter, and live disk read of direct files.
- **Largest Files**: Flat report of the top 500 largest files with full paths, search, category and minimum size filters, **Old & large (90d+)** toggle, and **CSV / JSON** report export.
- **Cleanup**: Groups **Safe to clear** items (Temp files, browser caches, dev/package caches, Windows Update download cache) and **Review first** items (old Downloads installers/archives, large `node_modules`, Rust `target`, Python `venv`/`.venv`).
- **Safe Deletion**: Moves items to the **Recycle Bin by default** (permanent deletion requires explicit confirmation), protects critical Windows OS paths, supports multi-select cleanup, Show in Explorer, and Copy Path.

## Tech Stack

- Electron 35
- React 19
- TypeScript 5
- Vite 6
- `electron-builder` (NSIS `.exe` installer for Windows x64)
- Pure CSS (no UI framework overhead)

## Development

```powershell
npm install
npm run typecheck
npm run build
npm start
```

## Build Windows Installer (`.exe`)

```powershell
npm run dist:win
```

The installer is generated at `dist-installer/Desktop Crawler Setup 1.0.0.exe`.
