import type { SyncStatus } from '../lib/useSync'

const LABELS: Record<SyncStatus, string> = {
  connecting: 'Connecting…',
  syncing: 'Syncing…',
  synced: 'Synced',
  offline: 'Offline, will sync later',
  'local-only': 'Saved on this device',
  full: 'Library full, not syncing',
}

const TITLES: Partial<Record<SyncStatus, string>> = {
  'local-only': 'Sync turns on when the app runs on its server.',
  full: 'Synced libraries hold up to 50,000 books and deletions. New changes stay on this device.',
}

interface SyncBadgeProps {
  status: SyncStatus
  viewerName?: string
  onRetry: () => void
}

export function SyncBadge({ status, viewerName, onRetry }: SyncBadgeProps) {
  const label = status === 'synced' && viewerName ? `Synced · ${viewerName}` : LABELS[status]
  return (
    <button
      type="button"
      className={`sync-badge sync-badge--${status}`}
      onClick={onRetry}
      title={TITLES[status] ?? 'Sync now'}
    >
      <span className="sync-badge__dot" aria-hidden />
      {label}
    </button>
  )
}
