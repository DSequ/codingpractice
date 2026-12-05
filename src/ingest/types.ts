/**
 * Ingestion pipeline: every source (pasted text, a post URL, a screenshot)
 * is turned into `Candidate`s that the user reviews before anything is saved.
 *
 *   ImportInput --(Importer.extract)--> Candidate[] --(enrich, optional)--> review UI --> Book
 *
 * URL and screenshot importers are expected to produce text (a caption, OCR
 * output) and hand it to `parseBookList`, so the parsing heuristics live in
 * one place.
 */

export type ImportInput =
  | { kind: 'text'; text: string }
  | { kind: 'url'; url: string }
  | { kind: 'image'; file: File }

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
  coverUrl?: string
  year?: number
  openLibraryKey?: string
  enrichment: EnrichmentState
}

export interface Importer<K extends ImportKind = ImportKind> {
  kind: K
  label: string
  description: string
  available: boolean
  extract(input: Extract<ImportInput, { kind: K }>): Promise<Candidate[]>
}

export class ImporterUnavailableError extends Error {
  constructor(kind: ImportKind) {
    super(`The "${kind}" importer isn't available yet.`)
    this.name = 'ImporterUnavailableError'
  }
}
