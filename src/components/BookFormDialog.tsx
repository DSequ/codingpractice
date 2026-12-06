import { useState, type FormEvent } from 'react'
import { findBook } from '../ingest/openLibrary'
import { isISODate, todayISO } from '../lib/dates'
import { safeLink } from '../lib/links'
import { STATUSES, STATUS_LABELS, type Book, type BookStatus, type NewBook } from '../types'
import { Cover } from './Cover'
import { Modal } from './Modal'
import { StarRating } from './StarRating'

interface BookFormDialogProps {
  initial?: Book
  onSave: (book: NewBook) => void
  onClose: () => void
}

type LookupState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'message'; text: string }

export function BookFormDialog({ initial, onSave, onClose }: BookFormDialogProps) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [author, setAuthor] = useState(initial?.author ?? '')
  const [coverUrl, setCoverUrl] = useState(initial?.coverUrl ?? '')
  const [status, setStatus] = useState<BookStatus>(initial?.status ?? 'tbr')
  const [source, setSource] = useState(initial?.source ?? '')
  const [sourceUrl, setSourceUrl] = useState(initial?.sourceUrl ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [year, setYear] = useState(initial?.year)
  const [openLibraryKey, setOpenLibraryKey] = useState(initial?.openLibraryKey)
  const [rating, setRating] = useState(initial?.rating)
  const [finishedAt, setFinishedAt] = useState(initial?.finishedAt ?? '')

  const changeStatus = (next: BookStatus) => {
    setStatus(next)
    if (next === 'read' && !finishedAt) setFinishedAt(todayISO())
  }
  const [lookup, setLookup] = useState<LookupState>({ kind: 'idle' })
  const badLink = sourceUrl.trim() !== '' && !safeLink(sourceUrl)

  const lookUp = async () => {
    if (!title.trim()) return
    setLookup({ kind: 'loading' })
    try {
      const match = await findBook(title.trim(), author.trim())
      if (!match) {
        setLookup({ kind: 'message', text: 'No match on Open Library. You can still add it as-is.' })
        return
      }
      if (!author.trim()) setAuthor(match.author)
      if (match.coverUrl) setCoverUrl(match.coverUrl)
      setYear(match.year)
      setOpenLibraryKey(match.openLibraryKey)
      setLookup({
        kind: 'message',
        text: `Matched “${match.title}”${match.author ? ` by ${match.author}` : ''}${match.year ? ` (${match.year})` : ''}.`,
      })
    } catch {
      setLookup({ kind: 'message', text: 'Couldn’t reach Open Library. Try again later.' })
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || badLink) return
    onSave({
      title: title.trim(),
      author: author.trim(),
      coverUrl: coverUrl.trim() || undefined,
      status,
      source: source.trim() || undefined,
      sourceUrl: safeLink(sourceUrl),
      notes: notes.trim() || undefined,
      year,
      openLibraryKey,
      rating,
      // Leaving the date blank on a read book is allowed; it shows under "No finish date".
      finishedAt: isISODate(finishedAt) ? finishedAt : undefined,
      addedVia: initial?.addedVia ?? 'manual',
    })
  }

  return (
    <Modal
      title={initial ? 'Edit book' : 'Add a book'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="book-form" className="btn btn--primary" disabled={!title.trim() || badLink}>
            {initial ? 'Save changes' : 'Add to shelf'}
          </button>
        </>
      }
    >
      <form id="book-form" className="book-form" onSubmit={submit}>
        <div className="book-form__cover">
          <Cover title={title || 'Untitled'} author={author} url={coverUrl || undefined} />
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={lookUp}
            disabled={!title.trim() || lookup.kind === 'loading'}
          >
            {lookup.kind === 'loading' ? 'Searching…' : 'Find cover'}
          </button>
        </div>
        <div className="book-form__fields">
          <label className="field">
            <span>Title *</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />
          </label>
          <label className="field">
            <span>Author</span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} />
          </label>
          {lookup.kind === 'message' && <p className="hint">{lookup.text}</p>}
          <div className="field-row">
            <label className="field">
              <span>Status</span>
              <select value={status} onChange={(e) => changeStatus(e.target.value as BookStatus)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Cover image URL</span>
              <input value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} placeholder="https://…" />
            </label>
          </div>
          <div className="field-row">
            <div className="field">
              <span>Your rating</span>
              <div className="rating-row">
                <StarRating value={rating} onChange={setRating} label="Your rating" size="lg" />
                {rating !== undefined && (
                  <>
                    <span className="rating-row__value">{rating.toFixed(1)}</span>
                    <button type="button" className="link-btn" onClick={() => setRating(undefined)}>
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
            {status === 'read' && (
              <label className="field">
                <span>Finished on</span>
                <input type="date" value={finishedAt} max={todayISO()} onChange={(e) => setFinishedAt(e.target.value)} />
              </label>
            )}
          </div>
          <div className="field-row">
            <label className="field">
              <span>Where did you hear about it?</span>
              <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="@bookstagrammer, a friend…" />
            </label>
            <label className="field">
              <span>Source link</span>
              <input
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://instagram.com/p/…"
                inputMode="url"
                aria-invalid={badLink}
                aria-describedby={badLink ? 'source-link-error' : undefined}
              />
              {badLink && (
                <span id="source-link-error" className="error field__error">
                  Use a web link, like https://instagram.com/p/…
                </span>
              )}
            </label>
          </div>
          <label className="field">
            <span>Notes</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </label>
        </div>
      </form>
    </Modal>
  )
}
