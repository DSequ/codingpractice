import { useMemo, useRef, useState } from 'react'
import { importers, runImport } from '../ingest/importers'
import { findBook, mapWithConcurrency } from '../ingest/openLibrary'
import type { Candidate, ImportKind } from '../ingest/types'
import { bookKey, normalizeForMatch } from '../lib/normalize'
import { STATUSES, STATUS_LABELS, type BookStatus, type NewBook } from '../types'
import { Cover } from './Cover'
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

interface ImportDialogProps {
  existingKeys: Set<string>
  onImport: (books: NewBook[]) => void
  onClose: () => void
}

export function ImportDialog({ existingKeys, onImport, onClose }: ImportDialogProps) {
  const [kind, setKind] = useState<ImportKind>('text')
  const [text, setText] = useState('')
  const [source, setSource] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [candidates, setCandidates] = useState<Candidate[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<BookStatus>('tbr')
  const [error, setError] = useState<string | null>(null)
  const [enriching, setEnriching] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const patch = (id: string, change: Partial<Candidate> | ((current: Candidate) => Partial<Candidate>)) =>
    setCandidates(
      (prev) =>
        prev?.map((c) => (c.id === id ? { ...c, ...(typeof change === 'function' ? change(c) : change) } : c)) ??
        prev,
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
          author: current.author || match.author,
          coverUrl: match.coverUrl,
          year: match.year,
          openLibraryKey: match.openLibraryKey,
          confidence: current.author ? current.confidence : 'medium',
        }))
      } catch {
        if (!controller.signal.aborted) patch(c.id, { enrichment: 'error' })
      }
    })
    if (!controller.signal.aborted) setEnriching(false)
  }

  const findBooks = async () => {
    setError(null)
    try {
      const found = await runImport({ kind: 'text', text })
      if (found.length === 0) {
        setError('No books found. Try one book per line, like “Title by Author”.')
        return
      }
      setCandidates(found)
      setSelected(new Set(found.filter((c) => !isDuplicate(c)).map((c) => c.id)))
      void enrich(found)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }

  const back = () => {
    abortRef.current?.abort()
    setEnriching(false)
    setCandidates(null)
  }

  const close = () => {
    abortRef.current?.abort()
    onClose()
  }

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const chosen = useMemo(
    () => candidates?.filter((c) => selected.has(c.id) && c.title.trim()) ?? [],
    [candidates, selected],
  )

  const confirm = () => {
    onImport(
      chosen.map((c) => ({
        title: c.title.trim(),
        author: c.author.trim(),
        coverUrl: c.coverUrl,
        year: c.year,
        openLibraryKey: c.openLibraryKey,
        status,
        source: source.trim() || undefined,
        sourceUrl: sourceUrl.trim() || undefined,
        addedVia: 'text-import',
      })),
    )
  }

  if (candidates) {
    const allSelected = selected.size === candidates.length
    return (
      <Modal
        wide
        title={`Review ${candidates.length} book${candidates.length === 1 ? '' : 's'}`}
        subtitle="Fix anything the parser got wrong, then add the ones you want."
        onClose={close}
        footer={
          <>
            <button className="btn btn--ghost" onClick={back}>
              Back
            </button>
            <div className="spacer" />
            <label className="inline-field">
              Add as
              <select value={status} onChange={(e) => setStatus(e.target.value as BookStatus)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn--primary" onClick={confirm} disabled={chosen.length === 0}>
              Add {chosen.length} book{chosen.length === 1 ? '' : 's'}
            </button>
          </>
        }
      >
        <div className="review-toolbar">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(candidates.map((c) => c.id)))}
            />
            Select all
          </label>
          <span className="muted">{enriching ? 'Looking up covers on Open Library…' : ''}</span>
          <button className="btn btn--ghost btn--sm" onClick={() => enrich(candidates)} disabled={enriching}>
            Refresh covers
          </button>
        </div>
        <ul className="review-list">
          {candidates.map((c) => (
            <li key={c.id} className={`review-row ${selected.has(c.id) ? '' : 'review-row--off'}`}>
              <input
                type="checkbox"
                checked={selected.has(c.id)}
                onChange={() => toggle(c.id)}
                aria-label={`Include ${c.title}`}
              />
              <Cover title={c.title} url={c.coverUrl} size="sm" />
              <div className="review-row__fields">
                <input
                  className="review-row__title"
                  value={c.title}
                  onChange={(e) => patch(c.id, { title: e.target.value })}
                  aria-label="Title"
                />
                <div className="review-row__author">
                  <input
                    value={c.author}
                    placeholder="Author"
                    onChange={(e) => patch(c.id, { author: e.target.value })}
                    aria-label="Author"
                  />
                  <button
                    className="icon-btn icon-btn--sm"
                    title="Swap title and author"
                    onClick={() => patch(c.id, { title: c.author, author: c.title })}
                  >
                    ⇅
                  </button>
                </div>
                <p className="review-row__raw" title="Parsed from">
                  {c.raw}
                </p>
              </div>
              <div className="review-row__badges">
                {isDuplicate(c) && <span className="badge badge--warn">Already on shelf</span>}
                {!c.author && <span className="badge badge--warn">No author</span>}
                {c.enrichment === 'pending' && <span className="badge">Looking up…</span>}
                {c.enrichment === 'matched' && (
                  <span className="badge badge--ok">Open Library{c.year ? ` · ${c.year}` : ''}</span>
                )}
                {c.enrichment === 'not-found' && <span className="badge">No match</span>}
                {c.enrichment === 'error' && <span className="badge badge--warn">Lookup failed</span>}
              </div>
            </li>
          ))}
        </ul>
      </Modal>
    )
  }

  return (
    <Modal
      wide
      title="Import a reading list"
      subtitle="Grab book recs from a post and review them before they land on your shelf."
      onClose={close}
      footer={
        <>
          <button className="btn btn--ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn btn--primary" onClick={findBooks} disabled={!text.trim()}>
            Find books
          </button>
        </>
      }
    >
      <div className="source-tabs" role="tablist">
        {Object.values(importers).map((imp) => (
          <button
            key={imp.kind}
            role="tab"
            aria-selected={kind === imp.kind}
            className={`source-tab ${kind === imp.kind ? 'source-tab--active' : ''}`}
            disabled={!imp.available}
            onClick={() => setKind(imp.kind)}
            title={imp.description}
          >
            {imp.label}
            {!imp.available && <span className="badge">Soon</span>}
          </button>
        ))}
      </div>
      <div className="field">
        <span className="field__label-row">
          <label htmlFor="import-text">Caption or list</label>
          <button type="button" className="link-btn" onClick={() => setText(SAMPLE_CAPTION)}>
            Try a sample caption
          </button>
        </span>
        <textarea
          id="import-text"
          className="import-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder={'Paste an Instagram caption or any list, e.g.\n\n1. Circe by Madeline Miller\n2. Fourth Wing — Rebecca Yarros'}
          autoFocus
        />
      </div>
      <div className="field-row">
        <label className="field">
          <span>Where’s it from? (optional)</span>
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="@booksandlattes on Instagram" />
        </label>
        <label className="field">
          <span>Post link (optional)</span>
          <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://instagram.com/p/…" />
        </label>
      </div>
      {error && <p className="error">{error}</p>}
    </Modal>
  )
}
