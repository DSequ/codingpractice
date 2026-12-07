# TBR Shelf

A "to be read" tracker for book recs you find on Instagram, TikTok and elsewhere. Add books by hand, or import them from screenshots (of posts or book covers), pasted captions, links to best-seller and best-of lists, or a Goodreads / StoryGraph export. Every import goes through a review step before anything is saved.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173, including the /api routes
npm test         # unit tests (Vitest)
npm run build    # type-check + production build (+ database migrations when DATABASE_URL is set)
npm run lint
```

Stack: Vite, React 19, TypeScript, with a few server functions in `api/`. The library is always saved in `localStorage`, so the app works offline. When the server is reachable, it also syncs to Postgres.

## Features

- **Shelf**: cover grid with five statuses (To be read, Reading, Paused, Read, Did not finish), plus search, status filters, sorting, edit, and delete with undo.
- **Ratings**: 1–5 stars in half-star steps on every card and in the edit form. Click or tap the left or right half of a star, drag across to scrub, or tap the current rating again to clear it. With the keyboard, the arrow keys move by half a star, 0–5 jump to that rating, and Home clears it. "Highest rated" sorts by rating. Goodreads and StoryGraph imports bring their ratings along; StoryGraph's quarter stars round to the nearest half.
- **Yearly reading**: every Read book carries the exact day you finished it. Marking a book Read dates it today, and the toast offers "Change date". The edit form's "Finished on" field takes any past date. The **By year** tab groups finished books by year and then by month, with a count, the average rating and the busiest month. If you change a book's date from this tab, it follows the book to its new year. Read books without a date (from an older import, say) are listed under "No finish date", each with a date picker. Goodreads "Date Read" and StoryGraph "Last Date Read" come along on import. The shelf can sort by "Recently finished".
- **Up next**: the TBR queue in priority order. Drag to reorder (mouse, touch or keyboard), move a book to the top, or start reading it. New and imported books go to the top. Above the queue, "Reading now" lists books in progress, with paused ones offering Resume.
- **Import**:
  - *Screenshots*: OCR runs in the browser with Tesseract.js, so images never leave the device. It skips Instagram/TikTok screen text and rejoins list items that wrapped onto two lines. Pick several screenshots at once, for example every slide of a carousel; a book that shows up on more than one slide is listed once. Single-book **review cards** (a big title and author over fields like Genre / Publisher / Page count / My rating) are read from their heading. The poster's own rating isn't copied to yours. If a screenshot has no "Title by Author" text, it's treated as a **book cover**: the cover's words are matched against Open Library. Confident matches come pre-checked; looser ones are offered unchecked as "Best guess".
  - *Paste text*: captions, notes-app lists, anything with "Title by Author", "Title — Author" or "Title (Author)" lines.
  - *Link*: paste a list page, such as an NYT best-sellers list, a Goodreads list, a publisher's best-of page or a Wikipedia table. The server reads structured book data on the page (JSON-LD, schema.org microdata, Title/Author tables) and falls back to the page text. NYT lists use the NYT Books API when `NYT_API_KEY` is set; without it, you get labeled sample data. Instagram and TikTok links are refused with a hint to screenshot instead, because those pages are behind a login.
  - *Goodreads / StoryGraph CSV*: keeps each book's shelf (to-read, currently reading, paused, read, did-not-finish) and pulls covers by ISBN.
- **Open Library enrichment**: during review, fills in covers, missing authors and years for imports of up to 30 books, and for the selected books when you add them. The add form's "Find cover" uses it too.
- **Sync**: signed-in viewers sync their library through `/api/books`, which pulls on open and on focus and pushes about a second after each change. The newest edit to a book wins, and deletes sync too. Each account holds up to 50,000 books and deletions; past that, the header says "Library full" and new changes stay on the device. The header shows the sync state; without the server, the app shows "Saved on this device". Books never leave a device because a sync failed; they wait there:
  - *Signed out*: when the Cursor sign-in expires, the header says "Signed out, not syncing · N changes waiting" and a banner offers **Sign in again**, which reloads through the sign-in page and then pushes everything. Only a 401 or the host's sign-in page counts as signed out. If saves are still refused right after signing in, the banner says so and shows the server's reason instead of offering another reload.
  - *Offline or server errors*: the app retries by itself after 5, 15, 30 and then every 60 seconds, and again when the device comes back online. The badge shows the error code, and a banner shows the server's reason.
  - Writes are checked as same-origin with the browser's `Sec-Fetch-Site` header, falling back to `Origin` against the forwarded host. Behind the published host's proxy, the function's request URL names an internal host.
  - Changes go up in batches of at most 200, so big imports sync. If the server refuses a book (malformed, or over 20 KB), the others still save and the badge says "1 couldn’t sync".
- Mobile-first layout: dialogs open as bottom sheets on phones, with touch-sized controls.

## Hosting

The app is built to be published as a private Cursor app:

- `cursor-app.json` asks for a Postgres database. `migrations/` holds its schema, applied by `scripts/migrate.mjs` during the build.
- Sign-in comes from Cursor. `cursor/identity.ts` is generated, so don't edit it. Each signed-in viewer only sees their own books.
- Locally, `npm run dev` serves `api/*.ts` through a Vite plugin with an in-memory PGlite database. `cursor/identity.dev.ts` provides a simulated "Dev Viewer".
- Source links must be web addresses (http or https). The form adds https:// to a bare "instagram.com/p/…" and refuses anything else. The server strips other schemes before storing, and cards only render links that pass the same check.
- Link import fetches pages server-side, with guards. It only connects to public IP addresses, checked at connect time and on every redirect. IPv6 addresses are expanded before checking, so an IPv4 address mapped into IPv6 (in any notation) is judged as the IPv4 address it carries. Other ranges that embed or tunnel IPv4 (NAT64, 6to4, Teredo, IPv4-compatible) are refused outright. Responses are capped at 3 MB and requests time out after 10 s.

## Code map

```
api/                      server functions: books (sync), import-url (link import)
server/                   db (pg / PGlite), safeFetch, extractBooks, nyt, dev API plugin
migrations/               Postgres schema
src/
  ingest/                 everything that turns outside data into reviewable candidates
    types.ts              ImportInput / Candidate / Importer contracts
    importers.ts          registry: image (OCR + cover match), text, url, csv
    parseBookList.ts      free-text heuristics shared by text, OCR and link import
    coverMatch.ts         cover text → Open Library matches
    parseReadingExport.ts Goodreads / StoryGraph / generic CSV mapping
    urlImport.ts          client side of link import
    ocr.ts                lazy-loaded Tesseract.js
    openLibrary.ts        search + cover helpers
  lib/                    storage (versioned localStorage), useBooks, useSync, sync merge rules, dates, rating
  components/             Shelf cards, Up next queue, By year (ReadingYears), dialogs, sync badge
```

To add a source, add a variant to `ImportInput` and register an `Importer` in `importers.ts`. Unstructured sources should produce text and pass it to `parseBookList`, so the parsing rules stay in one place.

## Not built yet

- **Installable app / share sheet**: an installable app needs a web manifest and a service worker. Receiving shared screenshots needs the Web Share Target API, which Android Chrome supports and iOS Safari doesn't.
- **Better cover recognition**: OCR can't read stylized cover titles. A vision model would, but it needs an API key and costs money per image.
