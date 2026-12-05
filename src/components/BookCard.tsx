import { STATUSES, STATUS_LABELS, type Book, type BookStatus } from '../types'
import { Cover } from './Cover'

interface BookCardProps {
  book: Book
  /** 1-based position in the "Up next" queue, for TBR books. */
  queuePosition?: number
  onStatusChange: (status: BookStatus) => void
  onEdit: () => void
  onDelete: () => void
}

export function BookCard({ book, queuePosition, onStatusChange, onEdit, onDelete }: BookCardProps) {
  return (
    <article className="book-card">
      <Cover title={book.title} author={book.author} url={book.coverUrl} />
      <div className="book-card__body">
        <h3 className="book-card__title" title={book.title}>
          {book.title}
        </h3>
        <p className="book-card__author">{book.author || <span className="muted">Unknown author</span>}</p>
        <div className="chips">
          {queuePosition !== undefined && <span className="chip chip--queue">#{queuePosition} in queue</span>}
          {book.source && (
            <span className="chip" title={book.source}>
              {book.sourceUrl ? (
                <a href={book.sourceUrl} target="_blank" rel="noreferrer">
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
          <button className="btn btn--ghost btn--sm" onClick={onEdit}>
            Edit
          </button>
          <button className="btn btn--ghost btn--sm btn--danger" onClick={onDelete} aria-label={`Delete ${book.title}`}>
            Delete
          </button>
        </div>
      </div>
    </article>
  )
}
