import { parseBookList } from './parseBookList'
import {
  ImporterUnavailableError,
  type Candidate,
  type ImportInput,
  type ImportKind,
  type Importer,
} from './types'

const textImporter: Importer<'text'> = {
  kind: 'text',
  label: 'Paste text',
  description: 'An Instagram caption, a notes-app list, anything with titles and authors.',
  available: true,
  extract: async ({ text }) => parseBookList(text),
}

// Instagram captions aren't fetchable from the browser (auth + CORS), so this
// will need a small server-side proxy or the official oEmbed API.
const urlImporter: Importer<'url'> = {
  kind: 'url',
  label: 'Paste a link',
  description: 'Import straight from an Instagram or Threads post URL.',
  available: false,
  extract: async () => {
    throw new ImporterUnavailableError('url')
  },
}

// Planned: run OCR (e.g. Tesseract.js in-browser, or a vision model server-side)
// and pipe the recognized text through parseBookList.
const imageImporter: Importer<'image'> = {
  kind: 'image',
  label: 'Upload screenshot',
  description: 'Read titles off a screenshot of a book-list post.',
  available: false,
  extract: async () => {
    throw new ImporterUnavailableError('image')
  },
}

export const importers: { [K in ImportKind]: Importer<K> } = {
  text: textImporter,
  url: urlImporter,
  image: imageImporter,
}

export function runImport(input: ImportInput): Promise<Candidate[]> {
  const importer = importers[input.kind] as Importer
  return importer.extract(input as never)
}
