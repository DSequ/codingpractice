export const MAX_RATING = 5

/** Rounds to the nearest half star within 0.5–5; anything else (0, blank, junk) means unrated. */
export function normalizeRating(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value.trim() || NaN) : typeof value === 'number' ? value : NaN
  if (!Number.isFinite(n) || n <= 0) return undefined
  return Math.min(MAX_RATING, Math.max(0.5, Math.round(n * 2) / 2))
}

export function formatRating(rating: number | undefined): string {
  if (!rating) return 'Not rated'
  return `${rating} star${rating === 1 ? '' : 's'}`
}
