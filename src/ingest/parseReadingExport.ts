import { parseExportDate } from '../lib/dates'
import { normalizeRating } from '../lib/rating'
import type { BookStatus } from '../types'
import { parseCsvRecords } from './csv'
import { coverUrlFromIsbn } from './openLibrary'
import type { Candidate, ImportResult } from './types'

interface ExportFormat {
  name: string
  matches(headers: Set<string>): boolean
  toCandidate(record: Record<string, string>): Candidate | null
}

// Goodreads users often add custom exclusive shelves for DNF / on hold.
const SHELF_TO_STATUS: Record<string, BookStatus> = {
  'to-read': 'tbr',
  'currently-reading': 'reading',
  paused: 'paused',
  'on-hold': 'paused',
  read: 'read',
  'did-not-finish': 'dnf',
  dnf: 'dnf',
  abandoned: 'dnf',
}

const SERIES_SUFFIX = /\s*\([^()]*#\d+(?:\.\d+)?\)\s*$/u

function cleanIsbn(value: string | undefined): string | undefined {
  // Goodreads wraps ISBNs as ="0399590501" so spreadsheets keep leading zeros.
  const digits = value?.replace(/[="\s-]/g, '') ?? ''
  return /^(?:\d{9}[\dX]|\d{13})$/i.test(digits) ? digits : undefined
}

function toYear(value: string | undefined): number | undefined {
  const year = Number(value)
  return Number.isInteger(year) && year > 0 ? year : undefined
}

function candidate(fields: Omit<Candidate, 'id' | 'confidence' | 'enrichment'>): Candidate {
  return {
    ...fields,
    id: crypto.randomUUID(),
    confidence: 'high',
    coverUrl: fields.isbn ? coverUrlFromIsbn(fields.isbn) : undefined,
    enrichment: 'idle',
  }
}

const goodreads: ExportFormat = {
  name: 'Goodreads',
  matches: (h) => h.has('Exclusive Shelf') && h.has('Title') && h.has('Author'),
  toCandidate: (r) => {
    if (!r.Title) return null
    const shelf = r['Exclusive Shelf']
    return candidate({
      title: r.Title.replace(SERIES_SUFFIX, ''),
      author: r.Author,
      status: SHELF_TO_STATUS[shelf] ?? 'tbr',
      isbn: cleanIsbn(r.ISBN13) ?? cleanIsbn(r.ISBN),
      year: toYear(r['Original Publication Year']) ?? toYear(r['Year Published']),
      rating: normalizeRating(r['My Rating']),
      finishedAt: parseExportDate(r['Date Read']),
      raw: `Goodreads · ${shelf || 'no shelf'}`,
    })
  },
}

const storyGraph: ExportFormat = {
  name: 'StoryGraph',
  matches: (h) => h.has('Read Status') && h.has('Title') && h.has('Authors'),
  toCandidate: (r) => {
    if (!r.Title) return null
    const status = r['Read Status']
    return candidate({
      title: r.Title,
      author: r.Authors.split(',').slice(0, 2).map((a) => a.trim()).join(' & '),
      status: SHELF_TO_STATUS[status] ?? 'tbr',
      isbn: cleanIsbn(r['ISBN/UID']),
      // StoryGraph allows quarter stars; round to the nearest half.
      rating: normalizeRating(r['Star Rating']),
      finishedAt: parseExportDate(r['Last Date Read'] || r['Dates Read']),
      raw: `StoryGraph · ${status || 'no status'}`,
    })
  },
}

const generic: ExportFormat = {
  name: 'CSV',
  matches: (h) => h.has('Title') && (h.has('Author') || h.has('Authors')),
  toCandidate: (r) =>
    r.Title
      ? candidate({ title: r.Title, author: r.Author ?? r.Authors ?? '', isbn: cleanIsbn(r.ISBN), raw: 'CSV row' })
      : null,
}

const FORMATS = [goodreads, storyGraph, generic]

export class UnrecognizedCsvError extends Error {
  constructor() {
    super('This CSV doesn’t look like a Goodreads or StoryGraph export (it needs Title and Author columns).')
    this.name = 'UnrecognizedCsvError'
  }
}

/** Parses a Goodreads or StoryGraph library export (or any CSV with Title/Author columns). */
export function parseReadingExport(csvText: string): ImportResult {
  const { headers, records } = parseCsvRecords(csvText)
  const headerSet = new Set(headers)
  const format = FORMATS.find((f) => f.matches(headerSet))
  if (!format) throw new UnrecognizedCsvError()
  const candidates = records.map(format.toCandidate).filter((c): c is Candidate => c !== null)
  return { candidates, format: format.name }
}
