# TBR Shelf

A "to be read" tracker for book recs you find on Instagram, TikTok and elsewhere. Add books by hand, or import them from screenshots, pasted captions, or a Goodreads / StoryGraph export. Every import goes through a review step before anything is saved.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # parser unit tests (Vitest)
npm run build    # type-check + production build
npm run lint
```

Stack: Vite, React 19, TypeScript. Data lives in `localStorage` for now.

## Features

- **Shelf**: cover grid with status (To be read / Reading / Read), search, status filters, sorting, edit, and delete with undo.
- **Up next**: the TBR queue in priority order. Drag to reorder (mouse, touch or keyboard), move a book to the top, or start reading it. The top three are highlighted, and a "Reading now" section sits above the queue.
- **Import**:
  - *Screenshots*: OCR runs in the browser with Tesseract.js, so images never leave the device. It skips Instagram/TikTok screen text and rejoins list items that wrapped onto two lines.
  - *Paste text*: captions, notes-app lists, anything with "Title by Author", "Title — Author" or "Title (Author)" lines.
  - *Goodreads / StoryGraph CSV*: keeps each book's shelf (to-read, currently reading, read) and pulls covers by ISBN.
  - *Link*: placeholder; see below.
- **Open Library enrichment**: fills in covers, missing authors and publication years during import, and from "Find cover" in the add form.
- Mobile-first layout: dialogs open as bottom sheets on phones, with touch-sized controls.

## Code map

```
src/
  ingest/                 everything that turns outside data into reviewable candidates
    types.ts              ImportInput / Candidate / Importer contracts
    importers.ts          registry: image (OCR), text, csv, url (stub)
    parseBookList.ts      free-text heuristics shared by text + OCR (+ future URL import)
    parseReadingExport.ts Goodreads / StoryGraph / generic CSV mapping
    ocr.ts                lazy-loaded Tesseract.js
    openLibrary.ts        search + cover helpers
  lib/                    storage (versioned localStorage), useBooks hook, normalization
  components/             Shelf cards, Up next queue, dialogs
```

To add a source, add a variant to `ImportInput` and register an `Importer` in `importers.ts`. Unstructured sources should produce text and pass it to `parseBookList`, so the parsing rules stay in one place.

## Not built yet

- **Link import**: Instagram and TikTok captions can't be fetched from the browser because of login walls and CORS. This needs a small server proxy or the platforms' oEmbed APIs.
- **Sync across devices**: today each browser keeps its own copy of the library.
