import type { BookStatus } from '../types'

/**
 * Ingestion pipeline: every source (pasted text, screenshots, a CSV export,
 * later a post URL) is turned into `Candidate`s that the user reviews before
 * anything is saved.
 *
 *   ImportInput --(Importer.extract)--> Candidate[] --(enrich, optional)--> review UI --> Book
 *
 * Unstructured sources (screenshots via OCR, a caption fetched from a URL)
 * produce text and hand it to `parseBookList`, so the parsing heuristics live
 * in one place. Structured sources (CSV exports) map columns directly.
 */

export type ImportInput =
  | { kind: 'text'; text: string }
  | { kind: 'image'; files: File[] }
  | { kind: 'csv'; file: File }
  | { kind: 'url'; url: string }

export type ImportKind = ImportInput['kind']

export type Confidence = 'high' | 'medium' | 'low'

export type EnrichmentState = 'idle' | 'pending' | 'matched' | 'not-found' | 'error'

export interface Candidate {
  id: string
  title: string
  author: string
  confidence: Confidence
  /** The source line(s) this candidate was parsed from, shown during review. */
  raw: string
  /** Set by sources that know it (e.g. a Goodreads shelf); otherwise the user picks at review time. */
  status?: BookStatus
  coverUrl?: string
  year?: number
  isbn?: string
  openLibraryKey?: string
  rating?: number
  finishedAt?: string
  enrichment: EnrichmentState
  /** A guess the user should confirm, so it starts unchecked in review. */
  tentative?: boolean
}

export interface ImportProgress {
  label: string
  /** 0–1 */
  progress: number
}

export interface ImportResult {
  candidates: Candidate[]
  /** Intermediate text (e.g. OCR output) the user can inspect and re-parse. */
  text?: string
  /** Name of a recognized export format, e.g. "Goodreads". */
  format?: string
  /** Suggested "where's it from" label, e.g. the imported page's title. */
  sourceLabel?: string
  /** Something the user should know about this result, e.g. that it's sample data. */
  notice?: string
}

export interface ImportOptions {
  onProgress?: (progress: ImportProgress) => void
}

export interface Importer<K extends ImportKind = ImportKind> {
  kind: K
  label: string
  description: string
  available: boolean
  extract(input: Extract<ImportInput, { kind: K }>, options?: ImportOptions): Promise<ImportResult>
}

export class ImporterUnavailableError extends Error {
  constructor(kind: ImportKind) {
    super(`The "${kind}" importer isn't available yet.`)
    this.name = 'ImporterUnavailableError'
  }
}
