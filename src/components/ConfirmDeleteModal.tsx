import { useState } from 'react';
import { formatBytes, shortenMiddle } from '../utils/format';
import { IconAlert, IconTrash } from './Icons';

export interface PendingDeleteItem {
  path: string;
  isDir: boolean;
  size: number;
  name: string;
}

interface ConfirmDeleteModalProps {
  items: PendingDeleteItem[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: (mode: 'trash' | 'permanent') => void;
}

export function ConfirmDeleteModal({
  items,
  busy,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const [mode, setMode] = useState<'trash' | 'permanent'>('trash');
  const totalBytes = items.reduce((s, it) => s + it.size, 0);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title-row">
            <span className="modal-icon-warn">
              <IconTrash size={17} />
            </span>
            <h3>
              Remove {items.length === 1 ? '1 item' : `${items.length} items`}?
            </h3>
          </div>
          <p className="modal-subtitle">
            Estimated space to free:{' '}
            <strong className="mono">{formatBytes(totalBytes)}</strong>
          </p>
        </div>

        <div className="modal-list">
          {items.slice(0, 12).map((item) => (
            <div key={item.path} className="modal-item">
              <div className="modal-item-info">
                <span className="modal-item-name">{item.name}</span>
                <span className="modal-item-path" title={item.path}>
                  {shortenMiddle(item.path, 62)}
                </span>
              </div>
              <span className="mono muted">{formatBytes(item.size)}</span>
            </div>
          ))}
          {items.length > 12 ? (
            <div className="modal-more muted">
              …and {items.length - 12} more items
            </div>
          ) : null}
        </div>

        <div className="modal-mode-group">
          <label
            className={`mode-option ${mode === 'trash' ? 'is-selected' : ''}`}
          >
            <input
              type="radio"
              name="delete-mode"
              checked={mode === 'trash'}
              onChange={() => setMode('trash')}
            />
            <div>
              <div className="mode-title">Move to Recycle Bin (Recommended)</div>
              <div className="mode-desc">
                Safe and reversible. Empty Recycle Bin afterwards to reclaim disk space on Windows.
              </div>
            </div>
          </label>

          <label
            className={`mode-option mode-danger ${mode === 'permanent' ? 'is-selected' : ''}`}
          >
            <input
              type="radio"
              name="delete-mode"
              checked={mode === 'permanent'}
              onChange={() => setMode('permanent')}
            />
            <div>
              <div className="mode-title">
                <IconAlert size={13} /> Delete permanently
              </div>
              <div className="mode-desc">
                Frees disk space immediately, but cannot be undone.
              </div>
            </div>
          </label>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${mode === 'permanent' ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => onConfirm(mode)}
            disabled={busy}
          >
            {busy
              ? 'Removing…'
              : mode === 'permanent'
                ? `Permanently Delete (${formatBytes(totalBytes)})`
                : `Move to Recycle Bin (${formatBytes(totalBytes)})`}
          </button>
        </div>
      </div>
    </div>
  );
}
