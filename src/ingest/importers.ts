import { matchCover } from './coverMatch'
import { recognizeImages } from './ocr'
import { searchBooks } from './openLibrary'
import { parseBookList } from './parseBookList'
import { parseReadingExport } from './parseReadingExport'
import {
  ImporterUnavailableError,
  type Candidate,
  type ImportInput,
  type ImportKind,
  type ImportOptions,
  type ImportResult,
  type Importer,
} from './types'

const imageImporter: Importer<'image'> = {
  kind: 'image',
  label: 'Screenshots',
  description: 'Read titles off screenshots of book-list posts or book covers.',
  available: true,
  extract: async ({ files }, options) => {
    const texts = await recognizeImages(files, options?.onProgress)
    const candidates: Candidate[] = []
    for (const [i, text] of texts.entries()) {
      const listed = parseBookList(text)
      if (listed.length > 0) {
        candidates.push(...listed)
        continue
      }
      // No list in this image: treat it as a cover.
      options?.onProgress?.({ label: 'Matching cover on Open Library…', progress: (i + 1) / texts.length })
      candidates.push(...(await matchCover(text, (q) => searchBooks(q, 5))))
    }
    return { candidates, text: texts.join('\n') }
  },
}

const textImporter: Importer<'text'> = {
  kind: 'text',
  label: 'Paste text',
  description: 'An Instagram caption, a notes-app list, anything with titles and authors.',
  available: true,
  extract: async ({ text }) => ({ candidates: parseBookList(text), text }),
}

const csvImporter: Importer<'csv'> = {
  kind: 'csv',
  label: 'Goodreads / StoryGraph',
  description: 'Upload the CSV library export from Goodreads or The StoryGraph.',
  available: true,
  extract: async ({ file }) => parseReadingExport(await file.text()),
}

// Instagram/TikTok captions aren't fetchable from the browser (auth + CORS), so
// this needs a server-side proxy or the platforms' oEmbed APIs, then parseBookList.
const urlImporter: Importer<'url'> = {
  kind: 'url',
  label: 'Paste a link',
  description: 'Import straight from a post URL.',
  available: false,
  extract: async () => {
    throw new ImporterUnavailableError('url')
  },
}

/** Display order in the import dialog. */
export const importers: { [K in ImportKind]: Importer<K> } = {
  image: imageImporter,
  text: textImporter,
  csv: csvImporter,
  url: urlImporter,
}

export function runImport(input: ImportInput, options?: ImportOptions): Promise<ImportResult> {
  const importer = importers[input.kind] as Importer
  return importer.extract(input as never, options)
}
