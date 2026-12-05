import { bookKey, normalizeForMatch } from '../lib/normalize'
import type { BookMatch } from './openLibrary'
import type { Candidate } from './types'

/**
 * Identifies books from OCR text of a cover (or a photo of one), where there
 * is no "Title by Author" line to parse. Cover OCR is noisy and stylized
 * lettering is often missed, so we search Open Library with each plausible
 * line and only trust results whose title words actually appear on the cover.
 */

export type SearchFn = (query: string) => Promise<BookMatch[]>

const STOPWORDS = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'for', 'novel', 'book'])
const MAX_QUERIES = 8
const TITLE_MATCH_THRESHOLD = 0.75

function words(value: string): string[] {
  return normalizeForMatch(value).split(' ').filter(Boolean)
}

function significant(tokens: string[]): string[] {
  return tokens.filter((t) => !STOPWORDS.has(t) && t.length > 1)
}

/** Keeps capitalized / all-caps words that look like real words; drops OCR garbage. */
function cleanLine(line: string): string | null {
  const tokens = line.split(/\s+/).map((t) => t.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter(Boolean)
  if (tokens.length === 0) return null
  const good = tokens.filter((t) => /^(?:\p{Lu}[\p{Ll}’']+|\p{Lu}{2,}|[\p{Ll}]{3,})$/u.test(t) && /[aeiouy]/i.test(t))
  if (good.length / tokens.length < 0.6 || !good.some((t) => t.length >= 3)) return null
  return good.join(' ')
}

export function coverQueries(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l): l is string => l !== null)
  const queries: string[] = []
  // Cover titles are often split one word per line ("THE" / "HOUSEMAID").
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].split(' ').length <= 2 && lines[i + 1].split(' ').length <= 2) {
      queries.push(`${lines[i]} ${lines[i + 1]}`)
    }
  }
  // Multi-word lines (titles, author names) are likelier to be real text than lone OCR fragments.
  queries.push(...lines.filter((l) => l.includes(' ')), ...lines.filter((l) => !l.includes(' ')))
  const unique = [...new Set(queries)].filter((q) => significant(words(q)).length > 0)
  return unique.slice(0, MAX_QUERIES)
}

interface Scored {
  match: BookMatch
  query: string
  titleScore: number
  /** Surname of an author appears on the cover. */
  authorOnCover: boolean
  /** First and last name both appear, strong enough to suggest books on the author alone. */
  fullNameOnCover: boolean
}

function score(match: BookMatch, coverTokens: Set<string>, query: string): Scored {
  const titleTokens = significant(words(match.title))
  const matched = titleTokens.filter((t) => coverTokens.has(t)).length
  const authors = match.author.split('&').map(words).filter((a) => a.length > 0)
  return {
    match,
    query,
    titleScore: titleTokens.length ? matched / titleTokens.length : 0,
    authorOnCover: authors.some((a) => coverTokens.has(a.at(-1)!)),
    fullNameOnCover: authors.some((a) => a.length >= 2 && coverTokens.has(a[0]) && coverTokens.has(a.at(-1)!)),
  }
}

function toCandidate(s: Scored, tentative: boolean): Candidate {
  return {
    id: crypto.randomUUID(),
    title: s.match.title,
    author: s.match.author,
    coverUrl: s.match.coverUrl,
    year: s.match.year,
    openLibraryKey: s.match.openLibraryKey,
    confidence: tentative ? 'low' : 'medium',
    enrichment: 'matched',
    tentative,
    raw: tentative ? `Cover shows “${s.query}”. Is it this one?` : `Matched from cover text “${s.query}”`,
  }
}

export async function matchCover(text: string, searchFn: SearchFn): Promise<Candidate[]> {
  const coverTokens = new Set(words(text))
  const results = await Promise.all(
    coverQueries(text).map(async (query) => {
      try {
        return (await searchFn(query)).map((m) => score(m, coverTokens, query))
      } catch {
        return []
      }
    }),
  )
  const scored = results.flat()

  const confident = new Map<string, Scored>()
  for (const s of scored) {
    if (s.titleScore < TITLE_MATCH_THRESHOLD) continue
    const key = bookKey(s.match.title, s.match.author)
    const best = confident.get(key)
    const rank = (x: Scored) => x.titleScore + (x.authorOnCover ? 0.5 : 0)
    if (!best || rank(s) > rank(best)) confident.set(key, s)
  }
  if (confident.size > 0) {
    // Covers often name the author's other books ("from the author of …"); prefer the best-supported
    // one and offer the others only when they're by an author named on the cover.
    const [best, ...rest] = [...confident.values()].sort(
      (a, b) => Number(b.authorOnCover) - Number(a.authorOnCover) || b.titleScore - a.titleScore,
    )
    const others = rest.filter((s) => s.authorOnCover && best.authorOnCover).slice(0, 2)
    return [toCandidate(best, false), ...others.map((s) => toCandidate(s, true))]
  }

  // Only the author was legible: offer their best-known books to pick from.
  const byAuthor = scored.filter((s) => s.fullNameOnCover && s.titleScore === 0)
  const seen = new Set<string>()
  return byAuthor
    .filter((s) => {
      const key = bookKey(s.match.title, s.match.author)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 3)
    .map((s) => toCandidate(s, true))
}
