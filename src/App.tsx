import { useEffect, useMemo, useState } from 'react'
import { BookCard } from './components/BookCard'
import { BookFormDialog } from './components/BookFormDialog'
import { ImportDialog } from './components/ImportDialog'
import { ReadingYears } from './components/ReadingYears'
import { SyncBadge, SyncNotice } from './components/SyncBadge'
import { UpNext } from './components/UpNext'
import { formatDay, isISODate, todayISO, yearOf } from './lib/dates'
import { bookKey } from './lib/normalize'
import { byRank, useBooks } from './lib/useBooks'
import { STATUSES, STATUS_LABELS, type Book, type BookStatus } from './types'

type View = 'shelf' | 'next' | 'years'
type StatusFilter = BookStatus | 'all'
type SortKey = 'queue' | 'recent' | 'finished' | 'rating' | 'title' | 'author'

type Dialog = { kind: 'none' } | { kind: 'add' } | { kind: 'edit'; id: string } | { kind: 'import' }

interface Toast {
  message: string
  action?: { label: string; run: () => void }
}

const SORTERS: Record<SortKey, (a: Book, b: Book) => number> = {
  queue: byRank,
  recent: (a, b) => b.addedAt.localeCompare(a.addedAt),
  finished: (a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '') || b.updatedAt.localeCompare(a.updatedAt),
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.title.localeCompare(b.title),
  title: (a, b) => a.title.localeCompare(b.title),
  author: (a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title),
}

export default function App() {
  const { books, addBooks, updateBook, removeBook, restoreBook, reorder, sync } = useBooks()
  const [view, setView] = useState<View>('shelf')
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('recent')
  const [dialog, setDialog] = useState<Dialog>({ kind: 'none' })
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  const counts = useMemo(() => {
    const result: Record<StatusFilter, number> = { all: books.length, tbr: 0, reading: 0, paused: 0, read: 0, dnf: 0 }
    for (const b of books) result[b.status]++
    return result
  }, [books])

  const queue = useMemo(() => books.filter((b) => b.status === 'tbr').sort(byRank), [books])
  const queuePositions = useMemo(() => new Map(queue.map((b, i) => [b.id, i + 1])), [queue])
  const reading = useMemo(
    () =>
      books
        .filter((b) => b.status === 'reading' || b.status === 'paused')
        .sort((a, b) => Number(a.status === 'paused') - Number(b.status === 'paused') || byRank(a, b)),
    [books],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return books
      .filter((b) => filter === 'all' || b.status === filter)
      .filter(
        (b) =>
          !q ||
          [b.title, b.author, b.source, b.notes].some((field) => field?.toLowerCase().includes(q)),
      )
      .sort(SORTERS[sort])
  }, [books, filter, query, sort])

  const finishedThisYear = useMemo(
    () => books.filter((b) => b.status === 'read' && isISODate(b.finishedAt) && yearOf(b.finishedAt) === new Date().getFullYear()).length,
    [books],
  )

  const existingKeys = useMemo(() => new Set(books.map((b) => bookKey(b.title, b.author))), [books])

  const closeDialog = () => setDialog({ kind: 'none' })
  const editing = dialog.kind === 'edit' ? books.find((b) => b.id === dialog.id) : undefined

  const changeStatus = (id: string, status: BookStatus) => {
    const book = books.find((b) => b.id === id)
    if (!book) return
    updateBook(id, { status })
    if (status === 'read' && book.status !== 'read') {
      setToast({
        message: `Finished “${book.title}” · ${formatDay(book.finishedAt ?? todayISO())}`,
        action: { label: 'Change date', run: () => setDialog({ kind: 'edit', id }) },
      })
    }
  }

  const deleteBook = (book: Book) => {
    removeBook(book.id)
    setToast({
      message: `Removed “${book.title}”`,
      action: { label: 'Undo', run: () => restoreBook(book) },
    })
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand__mark" aria-hidden>
            📚
          </span>
          <div>
            <h1>TBR Shelf</h1>
            <p className="muted">
              {counts.tbr} to read · {counts.reading} reading · {counts.read} read
              {counts.paused > 0 && ` · ${counts.paused} paused`}
            </p>
            <SyncBadge
              status={sync.status}
              viewerName={sync.viewerName}
              waiting={sync.waiting}
              skipped={sync.skipped}
              errorCode={sync.errorCode}
              errorDetail={sync.errorDetail}
              signInFailed={sync.signInFailed}
              onRetry={sync.syncNow}
            />
          </div>
        </div>
        <div className="app-header__actions">
          <button className="btn btn--ghost" onClick={() => setDialog({ kind: 'import' })}>
            Import
          </button>
          <button className="btn btn--primary" onClick={() => setDialog({ kind: 'add' })}>
            + Add book
          </button>
        </div>
      </header>
      <SyncNotice
        status={sync.status}
        waiting={sync.waiting}
        errorCode={sync.errorCode}
        errorDetail={sync.errorDetail}
        signInFailed={sync.signInFailed}
        onRetry={sync.syncNow}
      />

      <nav className="view-tabs" role="tablist" aria-label="View">
        <button
          role="tab"
          aria-selected={view === 'shelf'}
          className={`view-tab ${view === 'shelf' ? 'view-tab--active' : ''}`}
          onClick={() => setView('shelf')}
        >
          Shelf
        </button>
        <button
          role="tab"
          aria-selected={view === 'next'}
          className={`view-tab ${view === 'next' ? 'view-tab--active' : ''}`}
          onClick={() => setView('next')}
        >
          Up next
          {queue.length > 0 && <span className="segmented__count">{queue.length}</span>}
        </button>
        <button
          role="tab"
          aria-selected={view === 'years'}
          className={`view-tab ${view === 'years' ? 'view-tab--active' : ''}`}
          onClick={() => setView('years')}
        >
          By year
          {finishedThisYear > 0 && <span className="segmented__count">{finishedThisYear}</span>}
        </button>
      </nav>

      {view === 'years' ? (
        <ReadingYears
          books={books}
          onEdit={(id) => setDialog({ kind: 'edit', id })}
          onSetFinished={(id, finishedAt) => updateBook(id, { finishedAt })}
        />
      ) : view === 'next' ? (
        <UpNext
          queue={queue}
          reading={reading}
          onReorder={reorder}
          onStatusChange={changeStatus}
          onAdd={() => setDialog({ kind: 'add' })}
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="segmented" role="tablist" aria-label="Filter by status">
              {(['all', ...STATUSES] as StatusFilter[]).map((s) => (
                <button
                  key={s}
                  role="tab"
                  aria-selected={filter === s}
                  className={`segmented__item ${filter === s ? 'segmented__item--active' : ''}`}
                  onClick={() => setFilter(s)}
                >
                  {s === 'all' ? 'All' : STATUS_LABELS[s]}
                  <span className="segmented__count">{counts[s]}</span>
                </button>
              ))}
            </div>
            <div className="toolbar__right">
              <input
                className="search"
                type="search"
                placeholder="Search title, author, source…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search books"
              />
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort by">
                <option value="recent">Recently added</option>
                <option value="queue">Queue order</option>
                <option value="finished">Recently finished</option>
                <option value="rating">Highest rated</option>
                <option value="title">Title A–Z</option>
                <option value="author">Author A–Z</option>
              </select>
            </div>
          </div>

          {books.length === 0 ? (
            <section className="empty">
              <h2>Your shelf is empty</h2>
              <p className="muted">
                Add a book you heard about, or import screenshots of a bookstagram post and we’ll pull out the titles.
              </p>
              <div className="empty__actions">
                <button className="btn btn--primary" onClick={() => setDialog({ kind: 'import' })}>
                  Import books
                </button>
                <button className="btn btn--ghost" onClick={() => setDialog({ kind: 'add' })}>
                  Add manually
                </button>
              </div>
            </section>
          ) : visible.length === 0 ? (
            <section className="empty empty--compact">
              <p className="muted">No books match these filters.</p>
            </section>
          ) : (
            <section className="grid">
              {visible.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  queuePosition={queuePositions.get(book.id)}
                  onStatusChange={(status) => changeStatus(book.id, status)}
                  onRate={(rating) => updateBook(book.id, { rating })}
                  onEdit={() => setDialog({ kind: 'edit', id: book.id })}
                  onDelete={() => deleteBook(book)}
                />
              ))}
            </section>
          )}
        </>
      )}

      {dialog.kind === 'add' && (
        <BookFormDialog
          onClose={closeDialog}
          onSave={(book) => {
            addBooks([book])
            closeDialog()
            setToast({ message: `Added “${book.title}”` })
          }}
        />
      )}
      {editing && (
        <BookFormDialog
          key={editing.id}
          initial={editing}
          onClose={closeDialog}
          onSave={(book) => {
            updateBook(editing.id, book)
            closeDialog()
          }}
        />
      )}
      {dialog.kind === 'import' && (
        <ImportDialog
          existingKeys={existingKeys}
          onClose={closeDialog}
          onImport={(items) => {
            addBooks(items)
            closeDialog()
            setFilter('all')
            setToast({ message: `Added ${items.length} book${items.length === 1 ? '' : 's'} to your shelf` })
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.message}</span>
          {toast.action && (
            <button
              className="link-btn"
              onClick={() => {
                toast.action!.run()
                setToast(null)
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
