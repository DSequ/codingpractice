import { describe, expect, it } from 'vitest'
import { GET, POST } from '../api/books.js'

const post = (changes: unknown) =>
  POST(
    new Request('http://localhost/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ changes }),
    }),
  )

describe('POST /api/books', () => {
  it('saves the valid books in a batch and reports the ones it skipped', async () => {
    const now = new Date().toISOString()
    const ok = (id: string) => ({ id, updatedAt: now, deleted: false, data: { id, title: id, updatedAt: now } })
    const res = await post([
      ok('api-good-1'),
      { id: 'api-too-big', updatedAt: now, deleted: false, data: { title: 'Big', notes: 'x'.repeat(25_000) } },
      { id: 'api-bad-date', updatedAt: 'yesterday', deleted: false, data: { title: 'Bad' } },
      ok('api-good-2'),
    ])
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ applied: 2, skipped: ['api-too-big', 'api-bad-date'] })

    const rows = ((await (await GET(new Request('http://localhost/api/books'))).json()) as { books: { id: string }[] }).books
    expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining(['api-good-1', 'api-good-2']))
    expect(rows.map((r) => r.id)).not.toContain('api-too-big')
  })

  it('still refuses a request that is not a list of changes', async () => {
    expect((await post('nope')).status).toBe(400)
  })
})
