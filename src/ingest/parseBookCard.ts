import type { Candidate } from './types'

/**
 * Labels used by single-book review posts ("bookstagram cards"): a big title and author up top,
 * then fields like GENRE / PUBLISHER / PAGE COUNT / MY RATING.
 */
const CARD_LABELS = [
  /\bgenres?\b/i,
  /\bpublisher\b/i,
  /\bpage\s*count\b|\bpages\s*:/i,
  /\b(?:my\s+)?rating\b/i,
  /\bformat\b/i,
  /\bseries\b/i,
  /\btropes?\b/i,
  /\bspice(?:\s+level)?\b/i,
  /\b(?:release|pub(?:lication)?)\s+date\b/i,
  /\btranslat(?:or|ed\s+by)\b/i,
  /\bcontent\s+warnings?\b/i,
]

const TITLE_FIELD = /^(?:title|book)\s*[:\-–—]\s*(.+)$/iu
const AUTHOR_FIELD = /^(?:(?:authors?|written\s+by)\b|by\s*:)\s*[:\-–—]?\s*(.+)$/iu
/** Label alone on its line, value on the next ("AUTHOR" / "Tatiana Țîbuleac"). */
const TITLE_LABEL = /^(?:title|book)\s*:?$/iu
const AUTHOR_LABEL = /^(?:authors?|written\s+by)\s*:?$/iu

/** Words common in titles but rare in people's names; separates "MOTHER HAD GREEN EYES" from "TATIANA TIBULEAC". */
const TITLE_WORDS = new Set(
  'a an and the of my our your his her their had has have is was in on at to for with from this that when where how why what who we you i it me be not no all one into over under after before about'.split(
    ' ',
  ),
)

const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u

const SMALL_WORDS = new Set('a an and as at but by for from in nor of on or the to with'.split(' '))

function letters(line: string): number {
  return (line.match(/\p{L}/gu) ?? []).length
}

function isShouting(text: string): boolean {
  const upper = (text.match(/\p{Lu}/gu) ?? []).length
  return upper > 0 && upper >= letters(text) * 0.8
}

function titleCase(text: string): string {
  const words = text.toLowerCase().split(/\s+/)
  return words
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.replace(/^\p{Ll}/u, (c) => c.toUpperCase())))
    .join(' ')
}

function tidy(text: string): string {
  const cleaned = text
    .replace(/[|\\_~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s"'“”‘’.,:;-]+|[\s"'“”‘’.,:;-]+$/gu, '')
  return isShouting(cleaned) ? titleCase(cleaned) : cleaned
}

/** "TATIANA TIBULEAC, MONICA CURE" or "Emily Henry & Someone": every part is 2-4 capitalized name words. */
function looksLikeNames(line: string): boolean {
  const parts = line.split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean)
  if (parts.length === 0 || parts.length > 3) return false
  return parts.every((part) => {
    const words = part.split(/\s+/)
    return (
      words.length >= 2 &&
      words.length <= 4 &&
      words.every((w) => NAME_WORD.test(w) && !TITLE_WORDS.has(w.toLowerCase()))
    )
  })
}

/** The first credited name; later ones on review cards are usually translators or narrators. */
function primaryAuthor(line: string): string {
  return tidy(line.replace(/^by\s+/i, '').split(/\s*,\s*/)[0])
}

/**
 * Reads a single-book review card. Returns null unless the text carries at least two
 * card labels, so plain captions and lists fall through to `parseBookList`.
 */
export function parseBookCard(text: string): Candidate | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[^\p{L}\p{N}]+/u, '').trim())
    .filter((l) => letters(l) >= 2)
  const labelsFound = CARD_LABELS.filter((re) => lines.some((l) => re.test(l))).length
  if (labelsFound < 2) return null

  let title = ''
  let author = ''
  for (const [i, line] of lines.entries()) {
    const next = lines[i + 1] ?? ''
    title ||= line.match(TITLE_FIELD)?.[1] ?? (TITLE_LABEL.test(line) ? next : '')
    author ||= line.match(AUTHOR_FIELD)?.[1] ?? (AUTHOR_LABEL.test(line) ? next : '')
  }

  if (!title) {
    const firstLabel = lines.findIndex((l) => CARD_LABELS.some((re) => re.test(l)))
    const heading = lines.slice(0, firstLabel).filter((l) => letters(l) >= 3)
    const authorAt = heading.findLastIndex((l, i) => i > 0 && (looksLikeNames(l) || /^by\s+\S/i.test(l)))
    if (authorAt > 0) {
      title = heading.slice(0, authorAt).join(' ')
      author ||= heading[authorAt]
    } else {
      title = heading.join(' ')
    }
  }

  title = tidy(title)
  if (letters(title) < 3 || title.split(/\s+/).length > 16) return null
  return {
    id: crypto.randomUUID(),
    title,
    author: author ? primaryAuthor(author) : '',
    confidence: author ? 'high' : 'medium',
    raw: `Review card: ${lines.slice(0, 3).join(' / ')}`,
    enrichment: 'idle',
  }
}
