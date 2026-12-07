import { useMemo, useState } from 'react'
import { formatDay, isISODate, monthName, monthOf, todayISO, yearOf } from '../lib/dates'
import type { Book } from '../types'
import { Cover } from './Cover'

interface ReadingYearsProps {
  books: Book[]
  onEdit: (id: string) => void
  onSetFinished: (id: string, finishedAt: string) => void
}

type FinishedBook = Book & { finishedAt: string }

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function ReadingYears({ books, onEdit, onSetFinished }: ReadingYearsProps) {
  const [thisYear] = useState(() => new Date().getFullYear())
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  // The book last edited from this view; when its date moves to another year, the view follows it.
  const [followId, setFollowId] = useState<string | null>(null)

  const { byYear, undated } = useMemo(() => {
    const byYear = new Map<number, FinishedBook[]>()
    const undated: Book[] = []
    for (const book of books) {
      if (book.status !== 'read') continue
      if (!isISODate(book.finishedAt)) {
        undated.push(book)
        continue
      }
      const year = yearOf(book.finishedAt)
      byYear.set(year, [...(byYear.get(year) ?? []), book as FinishedBook])
    }
    for (const list of byYear.values()) list.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
    return { byYear, undated }
  }, [books])

  const years = [...new Set([thisYear, ...byYear.keys()])].sort((a, b) => b - a)
  const followed = followId ? books.find((b) => b.id === followId) : undefined
  const followedYear =
    followed?.status === 'read' && isISODate(followed.finishedAt) ? yearOf(followed.finishedAt) : undefined
  const defaultYear = byYear.has(thisYear) ? thisYear : (years.find((y) => byYear.has(y)) ?? thisYear)
  const year = followedYear ?? (chosenYear !== null && years.includes(chosenYear) ? chosenYear : defaultYear)

  const edit = (id: string) => {
    setFollowId(id)
    onEdit(id)
  }
  const chooseYear = (y: number) => {
    setFollowId(null)
    setChosenYear(y)
  }
  const setFinished = (id: string, value: string) => {
    // Typing a year digit by digit passes through dates like 0002-06-15; only commit plausible ones.
    if (!isISODate(value) || value < '1900-01-01' || value > todayISO()) return
    setFollowId(id)
    onSetFinished(id, value)
  }
  const finished = byYear.get(year) ?? []

  const monthGroups = new Map<number, FinishedBook[]>()
  for (const book of finished) {
    const month = monthOf(book.finishedAt)
    monthGroups.set(month, [...(monthGroups.get(month) ?? []), book])
  }
  const months = [...monthGroups.entries()]

  const rated = finished.filter((b) => b.rating !== undefined)
  const averageRating = rated.length ? rated.reduce((sum, b) => sum + b.rating!, 0) / rated.length : undefined
  const busiest = months.reduce<[number, FinishedBook[]] | null>(
    (best, entry) => (!best || entry[1].length > best[1].length ? entry : best),
    null,
  )

  return (
    <div className="years">
      <div className="segmented" role="tablist" aria-label="Year">
        {years.map((y) => (
          <button
            key={y}
            role="tab"
            aria-selected={y === year}
            className={`segmented__item ${y === year ? 'segmented__item--active' : ''}`}
            onClick={() => chooseYear(y)}
          >
            {y}
            <span className="segmented__count">{byYear.get(y)?.length ?? 0}</span>
          </button>
        ))}
      </div>

      <section className="year-summary" aria-live="polite">
        <p className="year-summary__headline">
          <strong>{finished.length}</strong> {finished.length === 1 ? 'book' : 'books'} read in {year}
          {year === thisYear && finished.length > 0 && ' so far'}
        </p>
        {finished.length > 0 && (
          <p className="year-summary__stats muted">
            {averageRating !== undefined && (
              <span>
                Average <span className="year-summary__star">★</span> {averageRating.toFixed(1)} ({rated.length} rated)
              </span>
            )}
            {busiest && busiest[1].length > 1 && (
              <span>
                Busiest month: {monthName(busiest[0])} ({busiest[1].length})
              </span>
            )}
          </p>
        )}
      </section>

      {finished.length === 0 ? (
        <section className="empty empty--compact">
          <p className="muted">
            Nothing finished in {year} yet. Mark a book <strong>Read</strong> and it lands here, dated today; you can
            change the date anytime.
          </p>
        </section>
      ) : (
        months.map(([month, list]) => (
          <section key={month} className="year-month">
            <h3 className="year-month__title">
              {monthName(month)} <span className="muted">{list.length}</span>
            </h3>
            <ol className="finished-list">
              {list.map((book) => (
                <li key={book.id}>
                  <button className="finished-row" onClick={() => edit(book.id)} title="Edit or change the date">
                    <Cover title={book.title} url={book.coverUrl} size="sm" />
                    <span className="finished-row__text">
                      <strong>{book.title}</strong>
                      <span className="muted">{book.author}</span>
                    </span>
                    <span className="finished-row__meta">
                      <span>{formatDay(book.finishedAt, false)}</span>
                      {book.rating !== undefined && <span className="finished-row__rating">★ {book.rating.toFixed(1)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}

      {undated.length > 0 && (
        <section className="year-undated">
          <h3 className="year-month__title">
            No finish date <span className="muted">{undated.length}</span>
          </h3>
          <p className="muted">
            {plural(undated.length, 'read book')} won’t count toward a year until {undated.length === 1 ? 'it has' : 'they have'}{' '}
            a date.
          </p>
          <ul className="finished-list">
            {undated.map((book) => (
              <li key={book.id} className="finished-row finished-row--undated">
                <Cover title={book.title} url={book.coverUrl} size="sm" />
                <span className="finished-row__text">
                  <strong>{book.title}</strong>
                  <span className="muted">{book.author}</span>
                </span>
                <input
                  type="date"
                  max={todayISO()}
                  aria-label={`Finish date for ${book.title}`}
                  onChange={(e) => setFinished(book.id, e.target.value)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
