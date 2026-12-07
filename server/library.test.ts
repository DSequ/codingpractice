import { describe, expect, it } from 'vitest'
import { sql } from './db.js'
import { cleanBook, saveChanges, type Change } from './library.js'

const book = (id: string, updatedAt: string, extra: Record<string, unknown> = {}): Change => ({
  id,
  updatedAt,
  deleted: false,
  data: { id, title: `Book ${id}`, ...extra },
})

async function rows(owner: string) {
  return sql<{ id: string; data: Record<string, unknown> | null; deleted: boolean }>(
    'select id, data, deleted from books where owner = $1 order by id',
    [owner],
  )
}

describe('cleanBook', () => {
  it('keeps web links and drops every other scheme', () => {
    expect(cleanBook({ title: 'A', sourceUrl: 'https://instagram.com/p/x' })).toEqual({
      title: 'A',
      sourceUrl: 'https://instagram.com/p/x',
    })
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,hi', 'instagram.com/p/x', 42]) {
      expect(cleanBook({ title: 'A', sourceUrl: bad })).toEqual({ title: 'A' })
    }
    expect(cleanBook({ title: 'A' })).toEqual({ title: 'A' })
  })
})

describe('saveChanges', () => {
  it('saves a batch in one go, last write wins, and strips unsafe links', async () => {
    const owner = 'test:batch'
    await saveChanges(owner, [
      book('a', '2026-01-01T00:00:00Z', { sourceUrl: 'javascript:alert(1)' }),
      book('b', '2026-01-01T00:00:00Z', { sourceUrl: 'https://example.com/list' }),
      book('a', '2026-01-02T00:00:00Z', { sourceUrl: 'javascript:alert(2)', title: 'Newest A' }),
    ])
    expect(await rows(owner)).toMatchObject([
      { id: 'a', data: { title: 'Newest A' } },
      { id: 'b', data: { sourceUrl: 'https://example.com/list' } },
    ])
    expect((await rows(owner))[0].data).not.toHaveProperty('sourceUrl')

    await saveChanges(owner, [book('a', '2025-12-31T00:00:00Z', { title: 'Stale' })])
    expect((await rows(owner))[0].data?.title).toBe('Newest A')

    await saveChanges(owner, [{ id: 'b', updatedAt: '2026-01-03T00:00:00Z', deleted: true, data: null }])
    expect((await rows(owner))[1]).toMatchObject({ deleted: true, data: null })
  })

  it('refuses changes that would grow a library past the cap, but still allows edits', async () => {
    const owner = 'test:cap'
    expect(await saveChanges(owner, [book('1', '2026-01-01T00:00:00Z'), book('2', '2026-01-01T00:00:00Z')], 3)).toEqual({
      ok: true,
      applied: 2,
    })
    expect(
      await saveChanges(owner, [book('3', '2026-01-01T00:00:00Z'), book('4', '2026-01-01T00:00:00Z')], 3),
    ).toEqual({ ok: false, reason: 'full', limit: 3 })
    expect(await rows(owner)).toHaveLength(2)

    expect(await saveChanges(owner, [book('3', '2026-01-01T00:00:00Z')], 3)).toMatchObject({ ok: true })
    expect(await saveChanges(owner, [book('1', '2026-02-01T00:00:00Z', { title: 'Edited' })], 3)).toMatchObject({
      ok: true,
    })
    expect((await rows(owner))[0].data?.title).toBe('Edited')
    expect(await saveChanges('test:other', [book('1', '2026-01-01T00:00:00Z')], 3)).toMatchObject({ ok: true })
  })
})
