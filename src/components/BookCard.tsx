import { formatDay } from '../lib/dates'
import { safeLink } from '../lib/links'
import { STATUSES, STATUS_LABELS, type Book, type BookStatus } from '../types'
import { Cover } from './Cover'
import { StarRating } from './StarRating'

interface BookCardProps {
  book: Book
  /** 1-based position in the "Up next" queue, for TBR books. */
  queuePosition?: number
  onStatusChange: (status: BookStatus) => void
  onRate: (rating: number | undefined) => void
  onEdit: () => void
  onDelete: () => void
}

export function BookCard({ book, queuePosition, onStatusChange, onRate, onEdit, onDelete }: BookCardProps) {
  const link = safeLink(book.sourceUrl)
  return (
    <article className="book-card">
      <Cover title={book.title} author={book.author} url={book.coverUrl} />
      <div className="book-card__body">
        <h3 className="book-card__title" title={book.title}>
          {book.title}
        </h3>
        <p className="book-card__author">{book.author || <span className="muted">Unknown author</span>}</p>
        <div className="rating-row">
          <StarRating value={book.rating} onChange={onRate} label={`Rating for ${book.title}`} />
          {book.rating !== undefined && <span className="rating-row__value">{book.rating.toFixed(1)}</span>}
        </div>
        <div className="chips">
          {queuePosition !== undefined && <span className="chip chip--queue">#{queuePosition} in queue</span>}
          {book.status === 'read' &&
            (book.finishedAt ? (
              <span className="chip chip--finished">Finished {formatDay(book.finishedAt)}</span>
            ) : (
              <button type="button" className="chip chip--action" onClick={onEdit}>
                Add finish date
              </button>
            ))}
          {book.source && (
            <span className="chip" title={book.source}>
              {link ? (
                <a href={link} target="_blank" rel="noreferrer">
                  {book.source}
                </a>
              ) : (
                book.source
              )}
            </span>
          )}
        </div>
        {book.notes && <p className="book-card__notes">{book.notes}</p>}
        <div className="book-card__actions">
          <select
            className={`status-select status-select--${book.status}`}
            value={book.status}
            onChange={(e) => onStatusChange(e.target.value as BookStatus)}
            aria-label={`Status for ${book.title}`}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <button
            className="btn btn--ghost btn--sm btn--square"
            onClick={onEdit}
            aria-label={`Edit ${book.title}`}
            title="Edit"
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M4 20h4L19 9l-4-4L4 16v4Z M13.5 6.5l4 4" />
            </svg>
          </button>
          <button
            className="btn btn--ghost btn--sm btn--square btn--danger"
            onClick={onDelete}
            aria-label={`Delete ${book.title}`}
            title="Delete"
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3" />
            </svg>
          </button>
        </div>
      </div>
    </article>
  )
}
