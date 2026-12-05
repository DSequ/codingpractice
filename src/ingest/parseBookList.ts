import { bookKey } from '../lib/normalize'
import type { Candidate, Confidence } from './types'

const NUMBERED_MARKER = /^\s*(?:\d{1,3}\s*[.)\]:]\s+|\d\uFE0F?\u20E3\s*|#\d{1,3}\s+)/u
const BULLET_MARKER = /^(?:[\s\p{Extended_Pictographic}\uFE0F•*·▪▫◦►▶>~+\-–—]|\u200D)+/u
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

function looksLikeAuthor(value: string): boolean {
  if (!value || value.length > 60 || /https?:|www\./i.test(value)) return false
  if (!/^\p{Lu}/u.test(value)) return false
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

function isNoise(line: string): boolean {
  return /https?:\/\/|www\./i.test(line) || /^@\S+$/u.test(line)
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

  const push = (parsed: ParsedLine, raw: string) => {
    const key = bookKey(parsed.title, parsed.author)
    if (seen.has(key)) return
    seen.add(key)
    candidates.push({ id: crypto.randomUUID(), ...parsed, raw, enrichment: 'idle' })
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const raw = rawLine.trim()
    if (!raw) continue

    const byLine = raw.match(BY_LINE)
    if (byLine) {
      const author = cleanAuthor(byLine[1])
      const previous = candidates[candidates.length - 1]
      if (looksLikeAuthor(author)) {
        if (pending) {
          push({ title: pending.title, author, confidence: 'high' }, `${pending.raw}\n${raw}`)
          pending = null
          continue
        }
        if (previous && !previous.author) {
          previous.author = author
          previous.confidence = 'high'
          previous.raw += `\n${raw}`
          continue
        }
      }
    }
    pending = null

    const isNumbered = NUMBERED_MARKER.test(raw)
    let line = raw.replace(NUMBERED_MARKER, '')
    const hasBullet = !isNumbered && BULLET_MARKER.test(line)
    line = line.replace(BULLET_MARKER, '').replace(HASHTAG, '').replace(RATING, '')
    line = line.replace(TRAILING_DECORATION, '').trim()
    if (!line || isNoise(line)) continue

    const parsed = splitTitleAuthor(line)
    if (parsed) {
      push(parsed, raw)
      continue
    }
    if (isHeading(line)) continue

    const title = cleanTitle(line)
    if (!looksLikeTitle(title) || title.split(/\s+/).length > 10) continue
    if (isNumbered || hasBullet) {
      push({ title, author: '', confidence: 'low' }, raw)
    } else {
      pending = { title, raw }
    }
  }

  return candidates
}
