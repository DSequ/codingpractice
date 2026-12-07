import { describe, expect, it } from 'vitest'
import { runImport } from './importers'
import { parseBookCard } from './parseBookCard'
import { parseBookList } from './parseBookList'

// Tesseract output for an Instagram review-card slide (cover art on the left, fields on the right).
const SUMMER_CARD_OCR =
  'THE SUMMER MY\nMOTHER HAD GREEN EYES\nTATIANA TIBULEAC, MONICA CURE\n\nGENRE\nThe Summer LITERARY FICTION\nMy Mother Had\n' +
  'GreenEyes PUBLISHER\n\\ DEEP VELLUM\nBY PUBLISHING o\ngC ’ PAGE COUNT\ny ” 186 PAGES\nPhe, MY RATING\n2.2.0.2.0.¢\n' +
  'Over one unforgettable summer, a\nbroken Rudi between a mother\nand son transforms. A story of\n' +
  '1odemption, forgiveness, and contempt\n< that will ripsyourheart out.\n'

describe('parseBookCard', () => {
  it('reads the title and first author from a review card heading', () => {
    expect(parseBookCard(SUMMER_CARD_OCR)).toMatchObject({
      title: 'The Summer My Mother Had Green Eyes',
      author: 'Tatiana Tibuleac',
      confidence: 'high',
    })
  })

  it('reads labeled Title / Author fields', () => {
    const caption = '📖 Title: Yellowface\n✍️ Author: R.F. Kuang\n🏷️ Genre: Literary fiction\n⭐ Rating: 4.5/5\nLoved it!'
    expect(parseBookCard(caption)).toMatchObject({ title: 'Yellowface', author: 'R.F. Kuang' })
  })

  it('reads labels with the value on the next line', () => {
    const card = 'TITLE\nTHE HOUSEMAID\nAUTHOR\nFREIDA MCFADDEN\nGENRE\nTHRILLER\nSPICE LEVEL\n1/5'
    expect(parseBookCard(card)).toMatchObject({ title: 'The Housemaid', author: 'Freida Mcfadden' })
  })

  it('keeps a title-only card for Open Library to fill in the author', () => {
    expect(parseBookCard('FOURTH WING\nGENRE\nROMANTASY\nPAGE COUNT\n512 PAGES')).toMatchObject({
      title: 'Fourth Wing',
      author: '',
      confidence: 'medium',
    })
  })

  it('ignores captions without card fields', () => {
    expect(parseBookCard('Circe by Madeline Miller\nPiranesi by Susanna Clarke')).toBeNull()
  })
})

describe('booksInText (via the text importer)', () => {
  it('prefers a list when the text names several books, even with genre lines', async () => {
    const caption = 'Circe by Madeline Miller\nGenre: mythology\n\nPiranesi by Susanna Clarke\nGenre: fantasy\nRating: 5/5'
    const { candidates } = await runImport({ kind: 'text', text: caption })
    expect(candidates.map((c) => c.title)).toEqual(['Circe', 'Piranesi'])
  })

  it('uses the card for a single-book review', async () => {
    const { candidates } = await runImport({ kind: 'text', text: SUMMER_CARD_OCR })
    expect(candidates.map((c) => [c.title, c.author])).toEqual([['The Summer My Mother Had Green Eyes', 'Tatiana Tibuleac']])
  })
})

describe('parseBookList author check', () => {
  it('does not take publisher words for an author', () => {
    expect(parseBookList(SUMMER_CARD_OCR).map((c) => c.author)).not.toContain('PUBLISHING o')
    expect(parseBookList('Deep Vellum\nby Publishing')).toEqual([])
  })
})
