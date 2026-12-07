import type { SyncStatus } from '../lib/useSync'

const LABELS: Record<SyncStatus, string> = {
  connecting: 'Connecting…',
  syncing: 'Syncing…',
  synced: 'Synced',
  offline: 'Offline, will retry',
  'local-only': 'Saved on this device',
  full: 'Library full, not syncing',
  'signed-out': 'Signed out, not syncing',
  error: 'Sync failed, will retry',
}

const TITLES: Partial<Record<SyncStatus, string>> = {
  'local-only': 'Sync turns on when the app runs on its server.',
  full: 'Synced libraries hold up to 50,000 books and deletions. New changes stay on this device.',
  'signed-out': 'Your sign-in expired. Tap to sign in again.',
}

interface SyncBadgeProps {
  status: SyncStatus
  viewerName?: string
  /** Changes on this device the server doesn't have yet. */
  waiting: number
  /** Books the server refused (malformed or over 20 KB); they stay on this device. */
  skipped: number
  errorCode?: number
  onRetry: () => void
}

const signInAgain = () => window.location.reload()

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function SyncBadge({ status, viewerName, waiting, skipped, errorCode, onRetry }: SyncBadgeProps) {
  let label = status === 'synced' && viewerName ? `Synced · ${viewerName}` : LABELS[status]
  if (status === 'error' && errorCode) label = `Sync failed (${errorCode}), will retry`
  if (waiting > 0 && status !== 'synced' && status !== 'syncing' && status !== 'local-only') {
    label += ` · ${plural(waiting, 'change')} waiting`
  }
  if (status === 'synced' && skipped > 0) label += ` · ${skipped} couldn’t sync`
  return (
    <button
      type="button"
      className={`sync-badge sync-badge--${status}`}
      onClick={status === 'signed-out' ? signInAgain : onRetry}
      title={
        status === 'synced' && skipped > 0
          ? `${plural(skipped, 'book')} were too large or malformed to sync and stay on this device only.`
          : (TITLES[status] ?? 'Sync now')
      }
    >
      <span className="sync-badge__dot" aria-hidden />
      {label}
    </button>
  )
}

/** Shown under the header when syncing needs the person to act. */
export function SyncNotice({ status, waiting }: { status: SyncStatus; waiting: number }) {
  if (status !== 'signed-out') return null
  return (
    <div className="notice sync-notice" role="alert">
      <span>
        Your sign-in expired, so {waiting > 0 ? `${plural(waiting, 'change')} on this device haven’t` : 'nothing has'}{' '}
        synced yet. They’re safe here and will sync once you sign in.
      </span>
      <button type="button" className="btn btn--primary btn--sm" onClick={signInAgain}>
        Sign in again
      </button>
    </div>
  )
}
