import type { Candidate } from '../ingest/types'
import { STATUS_LABELS } from '../types'
import { Cover } from './Cover'

interface ImportReviewProps {
  candidates: Candidate[]
  selected: Set<string>
  enriching: boolean
  isDuplicate: (c: Candidate) => boolean
  onToggle: (id: string) => void
  onSelect: (ids: string[]) => void
  onPatch: (id: string, change: Partial<Candidate>) => void
  onEnrich: () => void
}

export function ImportReview({
  candidates,
  selected,
  enriching,
  isDuplicate,
  onToggle,
  onSelect,
  onPatch,
  onEnrich,
}: ImportReviewProps) {
  const allSelected = selected.size === candidates.length
  const hasShelves = candidates.some((c) => c.status)

  return (
    <>
      <div className="review-toolbar">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => onSelect(allSelected ? [] : candidates.map((c) => c.id))}
          />
          Select all
        </label>
        {hasShelves && (
          <button
            className="link-btn"
            onClick={() => onSelect(candidates.filter((c) => c.status === 'tbr' && !isDuplicate(c)).map((c) => c.id))}
          >
            Only “to read”
          </button>
        )}
        <span className="review-toolbar__status muted">{enriching ? 'Looking up covers…' : ''}</span>
        <button className="btn btn--ghost btn--sm" onClick={onEnrich} disabled={enriching}>
          Find missing covers
        </button>
      </div>
      <ul className="review-list">
        {candidates.map((c) => (
          <li key={c.id} className={`review-row ${selected.has(c.id) ? '' : 'review-row--off'}`}>
            <input
              type="checkbox"
              checked={selected.has(c.id)}
              onChange={() => onToggle(c.id)}
              aria-label={`Include ${c.title}`}
            />
            <Cover title={c.title} url={c.coverUrl} size="sm" />
            <div className="review-row__fields">
              <input
                className="review-row__title"
                value={c.title}
                onChange={(e) => onPatch(c.id, { title: e.target.value })}
                aria-label="Title"
              />
              <div className="review-row__author">
                <input
                  value={c.author}
                  placeholder="Author"
                  onChange={(e) => onPatch(c.id, { author: e.target.value })}
                  aria-label="Author"
                />
                <button
                  className="icon-btn icon-btn--sm"
                  title="Swap title and author"
                  aria-label="Swap title and author"
                  onClick={() => onPatch(c.id, { title: c.author, author: c.title })}
                >
                  ⇅
                </button>
              </div>
              <p className="review-row__raw" title="Parsed from">
                {c.raw}
              </p>
            </div>
            <div className="review-row__badges">
              {c.tentative && <span className="badge badge--warn">Best guess</span>}
              {c.status && <span className={`badge badge--${c.status}`}>{STATUS_LABELS[c.status]}</span>}
              {c.rating !== undefined && <span className="badge badge--rating">★ {c.rating.toFixed(1)}</span>}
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
    </>
  )
}
