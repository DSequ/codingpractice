import { describe, expect, it } from 'vitest'
import { parseCsv } from './csv'
import { parseReadingExport, UnrecognizedCsvError } from './parseReadingExport'

describe('parseCsv', () => {
  it('handles quotes, escaped quotes and embedded newlines', () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\n1,2,3\n')).toEqual([
      ['a', 'b, c', 'say "hi"\nthere'],
      ['1', '2', '3'],
    ])
  })
})

describe('parseReadingExport', () => {
  it('maps a Goodreads export, including shelves, ISBNs and series suffixes', () => {
    const csv = `Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies
61431922,"Fourth Wing (The Empyrean, #1)",Rebecca Yarros,"Yarros, Rebecca",,"=""1649374046""","=""9781649374042""",0,4.55,Entangled,Hardcover,517,2023,2023,,2024/01/02,to-read,to-read (#3),to-read,,,,0,0
35959740,Circe,Madeline Miller,"Miller, Madeline",,"=""""","=""""",5,4.26,Little Brown,Hardcover,393,2018,2018,2023/06/01,2023/05/01,,,read,,,,1,0`
    const { format, candidates } = parseReadingExport(csv)
    expect(format).toBe('Goodreads')
    expect(candidates).toMatchObject([
      { title: 'Fourth Wing', author: 'Rebecca Yarros', status: 'tbr', isbn: '9781649374042', year: 2023 },
      { title: 'Circe', author: 'Madeline Miller', status: 'read', isbn: undefined, year: 2018 },
    ])
    expect(candidates[0].coverUrl).toContain('/isbn/9781649374042-')
    expect(candidates.map((c) => c.rating)).toEqual([undefined, 5])
    expect(candidates.map((c) => c.finishedAt)).toEqual([undefined, '2023-06-01'])
  })

  it('maps a StoryGraph export', () => {
    const csv = `Title,Authors,Contributors,ISBN/UID,Format,Read Status,Last Date Read,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?
Good Omens,"Terry Pratchett, Neil Gaiman",,9780060853983,paperback,currently-reading,,,,,,,No
Piranesi,Susanna Clarke,,sg-123abc,digital,to-read,,,,,,,No
Ulysses,James Joyce,,,paperback,did-not-finish,,1.75,,,,,No
Middlemarch,George Eliot,,,paperback,paused,,4.25,,,,,No
Circe,Madeline Miller,,,paperback,read,2025/03/14,5,,,,,No`
    const { format, candidates } = parseReadingExport(csv)
    expect(format).toBe('StoryGraph')
    expect(candidates).toMatchObject([
      { title: 'Good Omens', author: 'Terry Pratchett & Neil Gaiman', status: 'reading', isbn: '9780060853983' },
      { title: 'Piranesi', author: 'Susanna Clarke', status: 'tbr', isbn: undefined },
      { title: 'Ulysses', status: 'dnf', rating: 2 },
      { title: 'Middlemarch', status: 'paused', rating: 4.5 },
      { title: 'Circe', status: 'read', rating: 5, finishedAt: '2025-03-14' },
    ])
    expect(candidates[0].rating).toBeUndefined()
  })

  it('rejects CSVs without title/author columns', () => {
    expect(() => parseReadingExport('Name,Price\nLamp,12')).toThrow(UnrecognizedCsvError)
  })
})
