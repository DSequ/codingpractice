import { describe, expect, it } from 'vitest'
import type { Book } from '../types'
import { mergeRemote, pendingChanges, type RemoteRow } from './sync'

const book = (id: string, updatedAt: string, title = id): Book => ({
  id,
  title,
  author: '',
  status: 'tbr',
  rank: 0,
  addedVia: 'manual',
  addedAt: updatedAt,
  updatedAt,
})
const row = (b: Book): RemoteRow => ({ id: b.id, data: b, updatedAt: b.updatedAt, deleted: false })
const T1 = '2026-12-05T10:00:00.000Z'
const T2 = '2026-12-05T11:00:00.000Z'

describe('mergeRemote', () => {
  it('adds books from other devices and keeps the newer edit', () => {
    const local = [book('a', T2, 'local edit'), book('b', T1, 'stale')]
    const remote = [row(book('a', T1, 'old')), row(book('b', T2, 'remote edit')), row(book('c', T1))]
    const merged = mergeRemote(local, {}, remote)
    expect(Object.fromEntries(merged.books.map((b) => [b.id, b.title]))).toEqual({
      a: 'local edit',
      b: 'remote edit',
      c: 'c',
    })
  })

  it('applies remote deletions unless the local copy was edited afterwards', () => {
    const local = [book('a', T1), book('b', T2)]
    const remote: RemoteRow[] = [
      { id: 'a', data: null, updatedAt: T2, deleted: true },
      { id: 'b', data: null, updatedAt: T1, deleted: true },
    ]
    expect(mergeRemote(local, {}, remote).books.map((b) => b.id)).toEqual(['b'])
  })

  it('does not resurrect a book deleted here after the server copy', () => {
    const merged = mergeRemote([], { a: T2 }, [row(book('a', T1))])
    expect(merged.books).toEqual([])
    expect(merged.changed).toBe(false)
  })
})

describe('pendingChanges', () => {
  it('sends only what the server has not seen', () => {
    const known = new Map([
      ['a', T1],
      ['b', T2],
    ])
    const changes = pendingChanges([book('a', T2), book('b', T2), book('c', T1)], { d: T1 }, known)
    expect(changes.map((c) => [c.id, c.deleted])).toEqual([
      ['a', false],
      ['c', false],
      ['d', true],
    ])
  })
})
