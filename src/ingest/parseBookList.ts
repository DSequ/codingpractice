import { bookKey } from '../lib/normalize'
import type { Candidate, Confidence } from './types'

const NUMBERED_MARKER = /^\s*(?:\d{1,3}\s*[.)\]:]\s+|\d\uFE0F?\u20E3\s*|#\d{1,3}\s+)/u
// Includes symbols OCR tends to emit in place of emoji bullets (©, ®, °, »).
const BULLET_MARKER = /^(?:[\s\p{Extended_Pictographic}\uFE0F•*·▪▫◦►▶>~+\-–—©®°»]|\u200D)+/u
const TRAILING_DECORATION = /(?:[\s\p{Extended_Pictographic}\uFE0F★☆✓✔|,;.]|\u200D)+$/u
const RATING = /\s*[([]?\s*(?:\d(?:\.\d+)?\s*\/\s*(?:5|10)|\d(?:\.\d+)?\s*stars?)\s*[)\]]?\s*$/iu
const HASHTAG = /#[\p{L}\p{N}_]+/gu
const QUOTES = /^["'“”‘’«»*_]+|["'“”‘’«»*_]+$/gu
const DASH_SEPARATOR = /\s+[-–—|]\s+|\s*[–—]\s*/u
const BY_SEPARATOR = /\s+by\s+/giu
const PAREN_AUTHOR = /^(.+?)\s*\(([^()\d]+)\)$/u
const BY_LINE = /^by\s+(.+)$/iu
/** Commentary after the author ("— obsessed!", "(audiobook)", ", 5 stars") is dropped. */
const AUTHOR_TERMINATOR = /\s+[-–—|]\s+|\s*[–—]\s*|\s*\(|,\s+(?=\p{Ll}|\d)/u

/** One or two capitalized words, e.g. the "McFadden" of a wrapped "Freida McFadden". */
const NAME_CONTINUATION = /^\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’.-]*)?$/u

const MAX_TITLE_WORDS = 14
const MAX_AUTHOR_WORDS = 6

interface ParsedLine {
  title: string
  author: string
  confidence: Confidence
}

function cleanTitle(value: string): string {
  return value.replace(TRAILING_DECORATION, '').replace(QUOTES, '').trim()
}

function cleanAuthor(value: string): string {
  return value
    .split(AUTHOR_TERMINATOR)[0]
    .replace(RATING, '')
    .replace(TRAILING_DECORATION, '')
    .replace(QUOTES, '')
    .replace(/^@/, '')
    .trim()
}

/** Words from publisher names and review-card labels that never appear in a person's name. */
const NOT_A_NAME =
  /\b(?:publishing|publishers?|press|books|edition|genres?|pages?|rating|fiction|nonfiction|count|paperback|hardcover|audiobook|format)\b/i

function looksLikeAuthor(value: string): boolean {
  if (!value || value.length > 60 || /https?:|www\./i.test(value)) return false
  if (!/^\p{Lu}/u.test(value) || NOT_A_NAME.test(value)) return false
  const words = value.split(/\s+/)
  return words.length <= MAX_AUTHOR_WORDS
}

function looksLikeTitle(value: string): boolean {
  if (!value || value.length > 150) return false
  if (!/[\p{L}\p{N}]/u.test(value)) return false
  return value.split(/\s+/).length <= MAX_TITLE_WORDS
}

function splitTitleAuthor(line: string): ParsedLine | null {
  const byMatches = [...line.matchAll(BY_SEPARATOR)]
  if (byMatches.length > 0) {
    // Use the last " by " so titles like "Stand by Me by Stephen King" still split correctly.
    const last = byMatches[byMatches.length - 1]
    const title = cleanTitle(line.slice(0, last.index))
    const author = cleanAuthor(line.slice(last.index! + last[0].length))
    if (looksLikeTitle(title) && looksLikeAuthor(author)) {
      return { title, author, confidence: 'high' }
    }
  }

  const dash = line.match(DASH_SEPARATOR)
  if (dash && dash.index! > 0) {
    const title = cleanTitle(line.slice(0, dash.index))
    const author = cleanAuthor(line.slice(dash.index! + dash[0].length))
    if (looksLikeTitle(title) && looksLikeAuthor(author)) {
      return { title, author, confidence: 'high' }
    }
  }

  const paren = line.match(PAREN_AUTHOR)
  if (paren) {
    const title = cleanTitle(paren[1])
    const author = cleanAuthor(paren[2])
    if (looksLikeTitle(title) && looksLikeAuthor(author)) {
      return { title, author, confidence: 'medium' }
    }
  }

  return null
}

/** App chrome from Instagram/TikTok screenshots and web-page furniture from link imports. */
const UI_NOISE = [
  /^(?:advertisement|continue reading|read more|see more|shop now|buy now|subscribe|sign up|newsletter)\b/i,
  /^liked by\b/i,
  /^view (?:all )?[\d,.]+ (?:comments|replies)/i,
  /\b[\d,.]+[km]?\s+(?:likes?|comments?|views?|shares?|followers?|replies)\b/i,
  /^(?:follow|following|message|reply|see translation|original audio|add a comment|sponsored|suggested for you)\b/i,
  /^[\d,.]+\s*(?:s|m|h|d|w|min|hr|hours?|days?|weeks?)(?: ago)?$/i,
]

function isNoise(line: string): boolean {
  if ((line.match(/\p{L}/gu) ?? []).length < 3) return true
  return /https?:\/\/|www\./i.test(line) || /^@\S+$/u.test(line) || UI_NOISE.some((re) => re.test(line))
}

function isHeading(line: string): boolean {
  return /[:?!]$/u.test(line)
}

/**
 * Extracts candidate title/author pairs from free-form text such as an
 * Instagram caption, a notes-app list, or OCR output from a screenshot.
 */
export function parseBookList(text: string): Candidate[] {
  const candidates: Candidate[] = []
  const seen = new Set<string>()
  // A skipped line that could be a title if the next line is "by Author".
  let pending: { title: string; raw: string } | null = null
  // The candidate produced by the previous non-empty line, if any.
  let lastLine: Candidate | null = null

  const push = (parsed: ParsedLine, raw: string): Candidate | null => {
    const key = bookKey(parsed.title, parsed.author)
    if (seen.has(key)) return null
    seen.add(key)
    const candidate: Candidate = { id: crypto.randomUUID(), ...parsed, raw, enrichment: 'idle' }
    candidates.push(candidate)
    return candidate
  }

  // A line ending in a dangling separator ("Title by" / "Title —") continues on the next line.
  const joined = text.replace(/(\s(?:by|[-–—|]))[ \t]*\r?\n[ \t]*(?=\S)/giu, '$1 ')

  for (const rawLine of joined.split(/\r?\n/)) {
    const raw = rawLine.trim()
    if (!raw) continue

    const byLine = raw.match(BY_LINE)
    if (byLine) {
      const author = cleanAuthor(byLine[1])
      const previous = candidates[candidates.length - 1]
      if (looksLikeAuthor(author)) {
        if (pending) {
          lastLine = push({ title: pending.title, author, confidence: 'high' }, `${pending.raw}\n${raw}`)
          pending = null
          continue
        }
        if (previous && !previous.author) {
          previous.author = author
          previous.confidence = 'high'
          previous.raw += `\n${raw}`
          lastLine = previous
          continue
        }
      }
    }
    pending = null

    const previousLine = lastLine
    lastLine = null

    const isNumbered = NUMBERED_MARKER.test(raw)
    let line = raw.replace(NUMBERED_MARKER, '')
    const hasBullet = !isNumbered && BULLET_MARKER.test(line)
    line = line.replace(BULLET_MARKER, '').replace(HASHTAG, '').replace(RATING, '')
    line = line.replace(TRAILING_DECORATION, '').trim()
    if (!line || isNoise(line)) continue

    // Screenshots wrap long list items onto a second, unmarked line.
    const continuation = previousLine && !isNumbered && !hasBullet ? previousLine : null
    if (continuation?.author && !continuation.author.includes(' ') && NAME_CONTINUATION.test(line)) {
      continuation.author += ` ${line}`
      continuation.raw += `\n${raw}`
      lastLine = continuation
      continue
    }

    const parsed = splitTitleAuthor(line)
    if (parsed && continuation && !continuation.author) {
      continuation.title += ` ${parsed.title}`
      continuation.author = parsed.author
      continuation.confidence = parsed.confidence
      continuation.raw += `\n${raw}`
      continue
    }
    if (parsed) {
      lastLine = push(parsed, raw)
      continue
    }
    if (isHeading(line)) continue

    const title = cleanTitle(line)
    if (!looksLikeTitle(title) || title.split(/\s+/).length > 10) continue
    if (isNumbered || hasBullet) {
      lastLine = push({ title, author: '', confidence: 'low' }, raw)
    } else {
      pending = { title, raw }
    }
  }

  return candidates
}
