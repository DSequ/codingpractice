import { useCallback, useEffect, useRef, useState } from 'react'
import type { Book } from '../types'
import { mergeRemote, pendingChanges, type Change, type RemoteRow, type Tombstones } from './sync'

export type SyncStatus = 'connecting' | 'synced' | 'syncing' | 'offline' | 'local-only' | 'full' | 'signed-out' | 'error'

const PUSH_DELAY_MS = 1200
/** Well under the server's 2,000-change and 8 MB request limits. */
const BATCH_CHANGES = 200
const BATCH_BYTES = 2_000_000
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000]

interface Library {
  books: Book[]
  tombstones: Tombstones
}

/** Why a request to /api/books didn't go through. */
class SyncError extends Error {
  readonly status: SyncStatus
  readonly code?: number
  constructor(status: SyncStatus, code?: number) {
    super(status)
    this.status = status
    this.code = code
  }
}

/** The published host answers a signed-out API call with its sign-in page or a 401, not with our JSON. */
async function check(res: Response, ready: boolean): Promise<Response> {
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json')
  if (res.status === 401 || res.status === 403) throw new SyncError('signed-out', res.status)
  if (res.ok && !isJson) {
    const page = await res.text()
    if (ready || /apps-gate|sign.?in/i.test(page)) throw new SyncError('signed-out')
    throw new SyncError('local-only')
  }
  if (res.status === 404 && !isJson) throw new SyncError('local-only')
  if (res.status === 507) throw new SyncError('full', 507)
  if (!res.ok) throw new SyncError('error', res.status)
  return res
}

function batches(changes: Change[]): Change[][] {
  const out: Change[][] = []
  let current: Change[] = []
  let bytes = 0
  for (const change of changes) {
    const size = JSON.stringify(change).length
    if (current.length > 0 && (current.length >= BATCH_CHANGES || bytes + size > BATCH_BYTES)) {
      out.push(current)
      current = []
      bytes = 0
    }
    current.push(change)
    bytes += size
  }
  if (current.length > 0) out.push(current)
  return out
}

/**
 * Keeps the local library in step with `/api/books` for the signed-in viewer.
 * When the app runs without its server (plain static hosting), it stays local-only.
 * Books are never removed locally because a sync failed; they wait here until it succeeds.
 */
export function useSync(library: Library, apply: (next: Library) => void) {
  const [status, setStatus] = useState<SyncStatus>('connecting')
  const [errorCode, setErrorCode] = useState<number>()
  const [skipped, setSkipped] = useState(0)
  const [waiting, setWaiting] = useState(0)
  const [viewerName, setViewerName] = useState<string>()
  const known = useRef(new Map<string, string>())
  const ready = useRef(false)
  const latest = useRef(library)
  useEffect(() => {
    latest.current = library
  }, [library])
  const inFlight = useRef<Promise<void> | null>(null)
  const retry = useRef<{ attempt: number; timer?: ReturnType<typeof setTimeout> }>({ attempt: 0 })
  const syncRef = useRef<() => Promise<void>>(async () => {})

  const fail = useCallback((error: unknown) => {
    const reason = error instanceof SyncError ? error : new SyncError(ready.current ? 'offline' : 'local-only')
    setStatus(reason.status)
    setErrorCode(reason.code)
    setWaiting(pendingChanges(latest.current.books, latest.current.tombstones, known.current).length)
    // Network drops and server errors heal on their own; sign-in and a full library need the person.
    if (reason.status === 'offline' || reason.status === 'error') {
      const delay = RETRY_DELAYS_MS[Math.min(retry.current.attempt, RETRY_DELAYS_MS.length - 1)]
      retry.current.attempt += 1
      clearTimeout(retry.current.timer)
      retry.current.timer = setTimeout(() => void syncRef.current(), delay)
    }
  }, [])

  const succeed = useCallback(() => {
    retry.current.attempt = 0
    clearTimeout(retry.current.timer)
    setErrorCode(undefined)
    setWaiting(0)
    setStatus('synced')
  }, [])

  const push = useCallback(async () => {
    if (!ready.current) return
    const { books, tombstones } = latest.current
    const changes = pendingChanges(books, tombstones, known.current)
    if (changes.length === 0) return
    setStatus('syncing')
    try {
      let refused = 0
      for (const batch of batches(changes)) {
        const res = await check(
          await fetch('/api/books', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ changes: batch }),
          }),
          true,
        )
        const result = (await res.json()) as { skipped?: string[] }
        refused += result.skipped?.length ?? 0
        for (const c of batch) known.current.set(c.id, c.updatedAt)
        const sentDeletions = batch.filter((c) => c.deleted && !result.skipped?.includes(c.id)).map((c) => c.id)
        if (sentDeletions.length > 0) {
          const current = latest.current
          const remaining = { ...current.tombstones }
          for (const id of sentDeletions) if (remaining[id] === known.current.get(id)) delete remaining[id]
          latest.current = { books: current.books, tombstones: remaining }
          apply(latest.current)
        }
      }
      if (refused > 0) setSkipped((n) => n + refused)
      succeed()
    } catch (error) {
      fail(error)
    }
  }, [apply, fail, succeed])

  const pull = useCallback(async () => {
    try {
      const res = await check(await fetch('/api/books', { headers: { accept: 'application/json' } }), ready.current)
      const data = (await res.json()) as { viewer?: { name?: string }; books: RemoteRow[] }
      setViewerName(data.viewer?.name || undefined)
      for (const row of data.books) known.current.set(row.id, row.updatedAt)
      const merged = mergeRemote(latest.current.books, latest.current.tombstones, data.books)
      if (merged.changed) apply({ books: merged.books, tombstones: merged.tombstones })
      latest.current = { books: merged.books, tombstones: merged.tombstones }
      ready.current = true
      succeed()
      await push()
    } catch (error) {
      fail(error)
    }
  }, [apply, fail, push, succeed])

  const sync = useCallback(() => {
    inFlight.current ??= pull().finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }, [pull])
  useEffect(() => {
    syncRef.current = sync
  }, [sync])

  useEffect(() => {
    void sync()
    const onVisible = () => document.visibilityState === 'visible' && void sync()
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    const pending = retry.current
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      clearTimeout(pending.timer)
    }
  }, [sync])

  useEffect(() => {
    if (!ready.current) return
    const timer = setTimeout(() => void push(), PUSH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [library, push])

  return { status, errorCode, skipped, waiting, viewerName, syncNow: sync }
}
