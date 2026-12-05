import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { MAX_RATING, formatRating } from '../lib/rating'

interface StarRatingProps {
  value?: number
  /** `undefined` clears the rating. */
  onChange: (rating: number | undefined) => void
  label: string
  size?: 'sm' | 'lg'
}

const STARS = [1, 2, 3, 4, 5]

function Star({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path d="M12 2.6l2.85 6.03 6.6.82-4.86 4.55 1.25 6.54L12 17.3l-5.84 3.24 1.25-6.54-4.86-4.55 6.6-.82z" />
    </svg>
  )
}

/**
 * Half-star rating input. Tap or click the left or right half of a star; drag across to scrub;
 * tap the current rating again to clear it. Keyboard: arrows step by half a star, 0–5 jump, Home clears.
 */
export function StarRating({ value, onChange, label, size = 'sm' }: StarRatingProps) {
  const [preview, setPreview] = useState<number | null>(null)
  const press = useRef<{ first: number; moved: boolean } | null>(null)
  const shown = preview ?? value ?? 0

  const ratingAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const fraction = (e.clientX - box.left) / box.width
    return Math.min(MAX_RATING, Math.max(0.5, Math.ceil(fraction * MAX_RATING * 2) / 2))
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const rating = ratingAt(e)
    press.current = { first: rating, moved: false }
    setPreview(rating)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rating = ratingAt(e)
    if (press.current) {
      if (rating !== press.current.first) press.current.moved = true
      setPreview(rating)
    } else if (e.pointerType === 'mouse') {
      setPreview(rating)
    }
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!press.current) return
    const rating = ratingAt(e)
    const tappedCurrent = !press.current.moved && rating === value
    press.current = null
    setPreview(null)
    onChange(tappedCurrent ? undefined : rating)
  }

  const cancel = () => {
    press.current = null
    setPreview(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = value ?? 0
    let next: number | undefined | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(MAX_RATING, current + 0.5)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = current - 0.5
    else if (e.key === 'Home' || e.key === 'Delete' || e.key === 'Backspace') next = 0
    else if (e.key === 'End') next = MAX_RATING
    else if (/^[0-5]$/.test(e.key)) next = Number(e.key)
    if (next === null) return
    e.preventDefault()
    onChange(next > 0 ? next : undefined)
  }

  return (
    <div
      className={`star-rating star-rating--${size} ${value ? '' : 'star-rating--empty'}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={MAX_RATING}
      aria-valuenow={value ?? 0}
      aria-valuetext={formatRating(value)}
      title={value ? formatRating(value) : 'Rate this book'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancel}
      onPointerLeave={() => !press.current && setPreview(null)}
      onKeyDown={onKeyDown}
    >
      {STARS.map((star) => {
        const fill = Math.max(0, Math.min(1, shown - (star - 1)))
        return (
          <span className="star" key={star}>
            <Star className="star__outline" />
            <span className="star__fill" style={{ width: `${fill * 100}%` }}>
              <Star />
            </span>
          </span>
        )
      })}
    </div>
  )
}
