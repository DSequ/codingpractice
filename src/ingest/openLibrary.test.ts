import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchBooks } from './openLibrary'

function mockDocs(docs: unknown[]) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ docs }))))
}

afterEach(() => vi.unstubAllGlobals())

describe('searchBooks', () => {
  it('uses the English edition when the work is filed under a translated title', async () => {
    mockDocs([
      {
        key: '/works/OL20825170W',
        title: 'El verano en que mi madre tuvo los ojos verdes',
        author_name: ['Tatiana Tibuleac'],
        cover_i: 10128896,
        editions: { docs: [{ title: 'The Summer My Mother Had Green Eyes', cover_i: 15256700 }] },
      },
    ])
    expect(await searchBooks('the summer my mother had green eyes')).toMatchObject([
      { title: 'The Summer My Mother Had Green Eyes', coverUrl: expect.stringContaining('/15256700-') },
    ])
  })

  it('keeps the work title and cover when the edition is just a variant', async () => {
    mockDocs([
      {
        key: '/works/OL1W',
        title: 'Fourth Wing',
        cover_i: 1,
        editions: { docs: [{ title: 'Fourth WIng', cover_i: 2 }] },
      },
    ])
    expect(await searchBooks('fourth wing')).toMatchObject([{ title: 'Fourth Wing', coverUrl: expect.stringContaining('/1-') }])
  })
})
