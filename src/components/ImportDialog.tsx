import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { importers, runImport } from '../ingest/importers'
import { findBook, mapWithConcurrency } from '../ingest/openLibrary'
import type { Candidate, ImportInput, ImportKind, ImportProgress } from '../ingest/types'
import { safeLink } from '../lib/links'
import { bookKey, normalizeForMatch } from '../lib/normalize'
import { STATUSES, STATUS_LABELS, type AddedVia, type BookStatus, type NewBook } from '../types'
import { ImportReview } from './ImportReview'
import { Modal } from './Modal'

const SAMPLE_CAPTION = `My cozy fall TBR 🍂📚 which one should I start with?

1. The Seven Husbands of Evelyn Hugo by Taylor Jenkins Reid
2. Fourth Wing — Rebecca Yarros ⭐⭐⭐⭐⭐
3. "Circe" by Madeline Miller
4. Book Lovers - Emily Henry
5. Piranesi (Susanna Clarke)
6. Project Hail Mary

Tag a friend who needs these! 👇
#booktok #tbr #bookstagram`

/** Above this, skip automatic Open Library lookups to stay polite to the free API. */
const AUTO_ENRICH_LIMIT = 30

const ADDED_VIA: Record<ImportKind, AddedVia> = {
  image: 'screenshot-import',
  text: 'text-import',
  csv: 'csv-import',
  url: 'url-import',
}

type Phase = { kind: 'input' } | { kind: 'working'; progress: ImportProgress } | { kind: 'review' }

interface ImportDialogProps {
  existingKeys: Set<string>
  onImport: (books: NewBook[]) => void
  onClose: () => void
}

export function ImportDialog({ existingKeys, onImport, onClose }: ImportDialogProps) {
  const [kind, setKind] = useState<ImportKind>('image')
  const [text, setText] = useState('')
  const [images, setImages] = useState<File[]>([])
  const [csvFile, setCsvFile] = useState<File | null>(null)
  const [link, setLink] = useState('')
  const [notice, setNotice] = useState<string | undefined>()
  const [resultSource, setResultSource] = useState<string | undefined>()
  const [source, setSource] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [phase, setPhase] = useState<Phase>({ kind: 'input' })
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [recognizedText, setRecognizedText] = useState<string | undefined>()
  const [format, setFormat] = useState<string | undefined>()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<BookStatus | 'keep'>('tbr')
  const [error, setError] = useState<string | null>(null)
  const [enriching, setEnriching] = useState(false)
  const [adding, setAdding] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const thumbnails = useMemo(() => images.map((f) => URL.createObjectURL(f)), [images])
  useEffect(() => () => thumbnails.forEach((url) => URL.revokeObjectURL(url)), [thumbnails])

  const patch = (id: string, change: Partial<Candidate> | ((current: Candidate) => Partial<Candidate>)) =>
    setCandidates((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...(typeof change === 'function' ? change(c) : change) } : c)),
    )

  const isDuplicate = (c: Candidate) => existingKeys.has(bookKey(c.title, c.author))

  const enrich = async (items: Candidate[]) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setEnriching(true)
    await mapWithConcurrency(items, 3, async (c) => {
      if (controller.signal.aborted) return
      patch(c.id, { enrichment: 'pending' })
      try {
        const match = await findBook(c.title, c.author, controller.signal)
        if (!match) return patch(c.id, { enrichment: 'not-found' })
        patch(c.id, (current) => ({
          enrichment: 'matched',
          // Adopt Open Library's casing/punctuation only when it's clearly the same title.
          title: normalizeForMatch(match.title) === normalizeForMatch(current.title) ? match.title : current.title,
          // Same name, better spelling ("Freida Mcfadden" from an all-caps screenshot → "Freida McFadden").
          author:
            !current.author || normalizeForMatch(match.author) === normalizeForMatch(current.author)
              ? match.author || current.author
              : current.author,
          coverUrl: current.coverUrl ?? match.coverUrl,
          year: current.year ?? match.year,
          openLibraryKey: match.openLibraryKey,
          confidence: current.author ? current.confidence : 'medium',
        }))
      } catch {
        if (!controller.signal.aborted) patch(c.id, { enrichment: 'error' })
      }
    })
    if (!controller.signal.aborted) setEnriching(false)
  }

  const input = (): ImportInput | null => {
    if (kind === 'image') return images.length ? { kind, files: images } : null
    if (kind === 'csv') return csvFile ? { kind, file: csvFile } : null
    if (kind === 'text') return text.trim() ? { kind, text } : null
    return link.trim() ? { kind, url: link.trim() } : null
  }

  const badPostLink = (kind === 'image' || kind === 'text') && sourceUrl.trim() !== '' && !safeLink(sourceUrl)

  const start = async () => {
    const request = input()
    if (!request || badPostLink) return
    setError(null)
    setPhase({ kind: 'working', progress: { label: 'Reading…', progress: 0 } })
    try {
      const result = await runImport(request, {
        onProgress: (progress) => setPhase({ kind: 'working', progress }),
      })
      if (result.candidates.length === 0) {
        setRecognizedText(result.text)
        setPhase({ kind: 'input' })
        setError(
          kind === 'image'
            ? 'Couldn’t recognize any books in those screenshots. Fix up the recognized text below, or type the title.'
            : kind === 'url'
              ? 'Couldn’t find a book list on that page.'
              : 'No books found. Try one book per line, like “Title by Author”.',
        )
        if (kind === 'image' && result.text) {
          setText(result.text)
          setKind('text')
        }
        return
      }
      setCandidates(result.candidates)
      setRecognizedText(result.text)
      setFormat(result.format)
      setNotice(result.notice)
      setResultSource(result.sourceLabel)
      setStatus(result.candidates.some((c) => c.status) ? 'keep' : 'tbr')
      setSelected(new Set(result.candidates.filter((c) => !isDuplicate(c) && !c.tentative).map((c) => c.id)))
      setPhase({ kind: 'review' })
      const unenriched = result.candidates.filter((c) => c.enrichment !== 'matched')
      if (kind !== 'csv' && unenriched.length <= AUTO_ENRICH_LIMIT) void enrich(unenriched)
    } catch (e) {
      setPhase({ kind: 'input' })
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }

  const back = () => {
    abortRef.current?.abort()
    setEnriching(false)
    setAdding(false)
    setPhase({ kind: 'input' })
  }

  const editRecognizedText = () => {
    back()
    setText(recognizedText ?? '')
    setKind('text')
  }

  const close = () => {
    abortRef.current?.abort()
    onClose()
  }

  const onPaste = (e: ClipboardEvent) => {
    const pasted = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    if (pasted.length === 0) return
    e.preventDefault()
    setImages((prev) => [...prev, ...pasted])
    setKind('image')
  }

  const chosen = candidates.filter((c) => selected.has(c.id) && c.title.trim())

  const confirm = async () => {
    const missing = chosen.filter((c) => !c.coverUrl && (!c.enrichment || c.enrichment === 'idle'))
    const found = new Map<string, Awaited<ReturnType<typeof findBook>>>()
    if (missing.length > 0 && missing.length <= AUTO_ENRICH_LIMIT) {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setAdding(true)
      await mapWithConcurrency(missing, 4, async (c) => {
        try {
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
          found.set(c.id, await findBook(c.title, c.author, signal))
        } catch {
          // Covers are a nice-to-have; add the book without one.
        }
      })
      if (controller.signal.aborted) return
    }
    onImport(
      chosen.map((c) => ({
        title: c.title.trim(),
        author: c.author.trim() || found.get(c.id)?.author || '',
        coverUrl: c.coverUrl ?? found.get(c.id)?.coverUrl,
        year: c.year ?? found.get(c.id)?.year,
        isbn: c.isbn,
        openLibraryKey: c.openLibraryKey ?? found.get(c.id)?.openLibraryKey,
        rating: c.rating,
        finishedAt: c.finishedAt,
        status: status === 'keep' ? (c.status ?? 'tbr') : status,
        source: source.trim() || resultSource || (format ? `${format} import` : undefined),
        sourceUrl: safeLink(sourceUrl) ?? (kind === 'url' ? safeLink(link) : undefined),
        addedVia: ADDED_VIA[kind],
      })),
    )
  }

  if (phase.kind === 'review') {
    return (
      <Modal
        wide
        title={`Review ${candidates.length} book${candidates.length === 1 ? '' : 's'}`}
        subtitle={
          format
            ? `From your ${format} export. Pick the ones you want on your shelf.`
            : resultSource
              ? `From “${resultSource}”. Pick the ones you want on your shelf.`
              : 'Fix anything we misread, then add the ones you want.'
        }
        onClose={close}
        footer={
          <>
            <button className="btn btn--ghost" onClick={back}>
              Back
            </button>
            {recognizedText && kind === 'image' && (
              <button className="btn btn--ghost" onClick={editRecognizedText}>
                Edit text
              </button>
            )}
            <div className="spacer" />
            <label className="inline-field">
              Add as
              <select value={status} onChange={(e) => setStatus(e.target.value as BookStatus | 'keep')}>
                {candidates.some((c) => c.status) && <option value="keep">Shelf from file</option>}
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn--primary" onClick={confirm} disabled={chosen.length === 0 || adding}>
              {adding ? 'Finding covers…' : `Add ${chosen.length}`}
            </button>
          </>
        }
      >
        {notice && <p className="notice">{notice}</p>}
        <ImportReview
          candidates={candidates}
          selected={selected}
          enriching={enriching}
          isDuplicate={isDuplicate}
          onToggle={(id) =>
            setSelected((prev) => {
              const next = new Set(prev)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }
          onSelect={(ids) => setSelected(new Set(ids))}
          onPatch={patch}
          onEnrich={() => enrich(candidates.filter((c) => c.enrichment !== 'matched'))}
        />
      </Modal>
    )
  }

  const working = phase.kind === 'working'

  return (
    <Modal
      wide
      title="Import books"
      subtitle="Grab recs from a post, a best-seller list or your old reading app, and review them before they land on your shelf."
      onClose={close}
      footer={
        <>
          <button className="btn btn--ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn btn--primary" onClick={start} disabled={!input() || badPostLink || working}>
            {working ? 'Working…' : 'Find books'}
          </button>
        </>
      }
    >
      <div className="import" onPaste={onPaste}>
        <div className="source-tabs" role="tablist">
          {Object.values(importers).map((imp) => (
            <button
              key={imp.kind}
              role="tab"
              aria-selected={kind === imp.kind}
              className={`source-tab ${kind === imp.kind ? 'source-tab--active' : ''}`}
              disabled={!imp.available || working}
              onClick={() => {
                setKind(imp.kind)
                setError(null)
              }}
              title={imp.description}
            >
              {imp.label}
              {!imp.available && <span className="badge">Soon</span>}
            </button>
          ))}
        </div>

        {kind === 'image' && (
          <>
            <label className="dropzone">
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  setImages((prev) => [...prev, ...(e.target.files ?? [])])
                  e.target.value = ''
                }}
                aria-label="Choose screenshots"
              />
              <strong>Choose screenshots</strong>
              <span className="muted">
                Book-list posts from Instagram or TikTok, or book covers. You can pick several, or paste an image here.
              </span>
            </label>
            {images.length > 0 && (
              <ul className="thumbs">
                {images.map((file, i) => (
                  <li key={thumbnails[i]}>
                    <img src={thumbnails[i]} alt={file.name} />
                    <button
                      className="thumbs__remove"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">Text is read on your device; screenshots aren’t uploaded anywhere.</p>
          </>
        )}

        {kind === 'text' && (
          <div className="field">
            <span className="field__label-row">
              <label htmlFor="import-text">Caption or list</label>
              <button type="button" className="link-btn" onClick={() => setText(SAMPLE_CAPTION)}>
                Try a sample
              </button>
            </span>
            <textarea
              id="import-text"
              className="import-textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              placeholder={'Paste an Instagram caption or any list, e.g.\n\n1. Circe by Madeline Miller\n2. Fourth Wing — Rebecca Yarros'}
            />
          </div>
        )}

        {kind === 'csv' && (
          <>
            <label className="dropzone">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                aria-label="Choose CSV export"
              />
              <strong>{csvFile ? csvFile.name : 'Choose your export (.csv)'}</strong>
              <span className="muted">Shelves come along: to-read, currently reading and read.</span>
            </label>
            <ul className="hint-list">
              <li>
                <strong>Goodreads:</strong> My Books → Import and export → Export library.
              </li>
              <li>
                <strong>StoryGraph:</strong> Manage account → Export StoryGraph library.
              </li>
            </ul>
          </>
        )}

        {kind === 'url' && (
          <>
            <label className="field">
              <span>Link to a book list</span>
              <input
                type="url"
                inputMode="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && start()}
                placeholder="https://www.nytimes.com/books/best-sellers/"
              />
            </label>
            <p className="hint">
              Works with NYT best sellers, Goodreads lists, Wikipedia, publisher and magazine “best of” pages. For
              Instagram or TikTok posts, import a screenshot instead.
            </p>
          </>
        )}

        {(kind === 'image' || kind === 'text') && (
          <div className="field-row">
            <label className="field">
              <span>Where’s it from? (optional)</span>
              <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="@booksandlattes on Instagram" />
            </label>
            <label className="field">
              <span>Post link (optional)</span>
              <input
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://instagram.com/p/…"
                inputMode="url"
                aria-invalid={badPostLink}
                aria-describedby={badPostLink ? 'post-link-error' : undefined}
              />
              {badPostLink && (
                <span id="post-link-error" className="error field__error">
                  Use a web link, like https://instagram.com/p/…
                </span>
              )}
            </label>
          </div>
        )}

        {working && (
          <div className="progress" role="status">
            <span>{phase.progress.label}</span>
            <div className="progress__bar">
              <div style={{ width: `${Math.round(phase.progress.progress * 100)}%` }} />
            </div>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </Modal>
  )
}
