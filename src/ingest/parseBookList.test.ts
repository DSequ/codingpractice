import { describe, expect, it } from 'vitest'
import { parseBookList } from './parseBookList'

const pairs = (text: string) => parseBookList(text).map((c) => [c.title, c.author])

describe('parseBookList', () => {
  it('parses a typical Instagram caption', () => {
    const caption = `My cozy fall TBR 🍂📚 which one should I start with?

1. The Seven Husbands of Evelyn Hugo by Taylor Jenkins Reid
2️⃣ Fourth Wing — Rebecca Yarros ⭐⭐⭐⭐⭐
📖 "Circe" by Madeline Miller
✨ Book Lovers - Emily Henry (5/5)
• Piranesi (Susanna Clarke)

Tag a friend who needs these! 👇
#booktok #tbr #bookstagram @penguinrandomhouse`

    expect(pairs(caption)).toEqual([
      ['The Seven Husbands of Evelyn Hugo', 'Taylor Jenkins Reid'],
      ['Fourth Wing', 'Rebecca Yarros'],
      ['Circe', 'Madeline Miller'],
      ['Book Lovers', 'Emily Henry'],
      ['Piranesi', 'Susanna Clarke'],
    ])
  })

  it('uses the last "by" so titles containing "by" survive', () => {
    expect(pairs('Stand by Me by Stephen King')).toEqual([['Stand by Me', 'Stephen King']])
  })

  it('drops commentary after the author', () => {
    expect(pairs('Babel by R.F. Kuang — obsessed with this one')).toEqual([['Babel', 'R.F. Kuang']])
  })

  it('ignores sentences that merely contain "by"', () => {
    expect(pairs('Swipe by to see my favorites!')).toEqual([])
  })

  it('joins a title line with a following "by Author" line', () => {
    expect(pairs('Tomorrow, and Tomorrow, and Tomorrow\nby Gabrielle Zevin')).toEqual([
      ['Tomorrow, and Tomorrow, and Tomorrow', 'Gabrielle Zevin'],
    ])
  })

  it('keeps list items without an author as low-confidence candidates', () => {
    const [candidate] = parseBookList('- Project Hail Mary')
    expect(candidate).toMatchObject({ title: 'Project Hail Mary', author: '', confidence: 'low' })
  })

  it('does not treat a numeric title as a list marker', () => {
    expect(pairs('1984 by George Orwell')).toEqual([['1984', 'George Orwell']])
  })

  it('skips Instagram/TikTok UI text picked up by OCR', () => {
    const ocr = `booksandlattes
Follow
Liked by Sarah and 1,204 others
® Babel by R.F. Kuang
View all 87 comments
2d`
    expect(pairs(ocr)).toEqual([['Babel', 'R.F. Kuang']])
  })

  it('rejoins list items that wrapped onto a second line in a screenshot', () => {
    const ocr = `2. The Housemaid by Freida
McFadden
3. The Seven Husbands of
Evelyn Hugo by Taylor Jenkins Reid
4. Circe by Madeline Miller
Piranesi
The Song of Achilles by
Madeline Miller`
    expect(pairs(ocr)).toEqual([
      ['The Housemaid', 'Freida McFadden'],
      ['The Seven Husbands of Evelyn Hugo', 'Taylor Jenkins Reid'],
      ['Circe', 'Madeline Miller'],
      ['The Song of Achilles', 'Madeline Miller'],
    ])
  })

  it('de-duplicates repeated books', () => {
    expect(pairs('Circe by Madeline Miller\ncirce - Madeline Miller')).toHaveLength(1)
  })
})
