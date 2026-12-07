import { describe, expect, it } from 'vitest'
import { coverQueries, matchCover, type SearchFn } from './coverMatch'
import type { BookMatch } from './openLibrary'

const book = (title: string, author: string): BookMatch => ({ title, author, openLibraryKey: `/works/${title}` })

/** Fake Open Library: returns canned results for queries containing a keyword. */
const fakeSearch =
  (table: Record<string, BookMatch[]>): SearchFn =>
  async (q) =>
    Object.entries(table).find(([k]) => q.toLowerCase().includes(k))?.[1] ?? []

describe('coverQueries', () => {
  it('drops OCR garbage and joins one-word title lines', () => {
    expect(coverQueries('she sees everything.\n-\nTHE\nHOUSEMAID\nghd dd dd')).toEqual([
      'THE HOUSEMAID',
      'she sees everything',
      'HOUSEMAID',
    ])
  })
})

describe('matchCover', () => {
  it('trusts a result whose title words are on the cover', async () => {
    const found = await matchCover(
      'JONATHAN STRANGE § MR NORRELL\nSUSANNA\nCLARKE\nPIRANESI',
      fakeSearch({
        piranesi: [book('Piranesi', 'Susanna Clarke'), book('Piranesi: Etchings', 'G. B. Piranesi')],
        jonathan: [book('Jonathan Strange & Mr Norrell', 'Susanna Clarke')],
      }),
    )
    expect(found.map((c) => [c.title, c.tentative])).toEqual([
      ['Piranesi', false],
      ['Jonathan Strange & Mr Norrell', true],
    ])
  })

  it('offers an author’s books as unchecked guesses when only the name is legible', async () => {
    const found = await matchCover(
      'EQLIRTE\nREBECCA YARROS',
      fakeSearch({ yarros: [book('Fourth Wing', 'Rebecca Yarros'), book('Iron Flame', 'Rebecca Yarros')] }),
    )
    expect(found.map((c) => [c.title, c.tentative])).toEqual([
      ['Fourth Wing', true],
      ['Iron Flame', true],
    ])
  })

  it('returns nothing rather than a weak guess', async () => {
    const found = await matchCover('-—\nLOW', fakeSearch({ low: [book('Overcoming Gravity', 'Steven Low')] }))
    expect(found).toEqual([])
  })
})
