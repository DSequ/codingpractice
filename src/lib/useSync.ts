import { useCallback, useEffect, useRef, useState } from 'react'
import type { Book } from '../types'
import { mergeRemote, pendingChanges, type RemoteRow, type Tombstones } from './sync'

export type SyncStatus = 'connecting' | 'synced' | 'syncing' | 'offline' | 'local-only' | 'full'

const PUSH_DELAY_MS = 1200

interface Library {
  books: Book[]
  tombstones: Tombstones
}

/**
 * Keeps the local library in step with `/api/books` for the signed-in viewer.
 * When the app runs without its server (plain static hosting), it stays local-only.
 */
export function useSync(library: Library, apply: (next: Library) => void) {
  const [status, setStatus] = useState<SyncStatus>('connecting')
  const [viewerName, setViewerName] = useState<string>()
  const known = useRef(new Map<string, string>())
  const ready = useRef(false)
  const latest = useRef(library)
  useEffect(() => {
    latest.current = library
  }, [library])
  const inFlight = useRef<Promise<void> | null>(null)

  const push = useCallback(async () => {
    if (!ready.current) return
    const { books, tombstones } = latest.current
    const changes = pendingChanges(books, tombstones, known.current)
    if (changes.length === 0) return
    setStatus('syncing')
    try {
      const res = await fetch('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ changes }),
      })
      if (res.status === 507) {
        setStatus('full')
        return
      }
      if (!res.ok) throw new Error(String(res.status))
      for (const c of changes) known.current.set(c.id, c.updatedAt)
      const sentDeletions = changes.filter((c) => c.deleted).map((c) => c.id)
      if (sentDeletions.length > 0) {
        const current = latest.current
        const remaining = { ...current.tombstones }
        for (const id of sentDeletions) if (remaining[id] === known.current.get(id)) delete remaining[id]
        apply({ books: current.books, tombstones: remaining })
      }
      setStatus('synced')
    } catch {
      setStatus('offline')
    }
  }, [apply])

  const pull = useCallback(async () => {
    try {
      const res = await fetch('/api/books', { headers: { accept: 'application/json' } })
      if (res.status === 404 || !(res.headers.get('content-type') ?? '').includes('application/json')) {
        setStatus('local-only')
        return
      }
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { viewer?: { name?: string }; books: RemoteRow[] }
      setViewerName(data.viewer?.name || undefined)
      for (const row of data.books) known.current.set(row.id, row.updatedAt)
      const merged = mergeRemote(latest.current.books, latest.current.tombstones, data.books)
      if (merged.changed) apply({ books: merged.books, tombstones: merged.tombstones })
      latest.current = { books: merged.books, tombstones: merged.tombstones }
      ready.current = true
      setStatus('synced')
      await push()
    } catch {
      setStatus(ready.current ? 'offline' : 'local-only')
    }
  }, [apply, push])

  const sync = useCallback(() => {
    inFlight.current ??= pull().finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }, [pull])

  useEffect(() => {
    void sync()
    const onVisible = () => document.visibilityState === 'visible' && void sync()
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [sync])

  useEffect(() => {
    if (!ready.current) return
    const timer = setTimeout(() => void push(), PUSH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [library, push])

  return { status, viewerName, syncNow: sync }
}
