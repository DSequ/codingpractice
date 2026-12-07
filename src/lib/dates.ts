/** Calendar dates are stored as local `YYYY-MM-DD` strings so a book finished late at night stays on that day. */

export function todayISO(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function toLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isISODate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = toLocalDate(value)
  return todayISO(date) === value
}

export function yearOf(iso: string): number {
  return Number(iso.slice(0, 4))
}

/** 0-based month index. */
export function monthOf(iso: string): number {
  return Number(iso.slice(5, 7)) - 1
}

export function monthName(month: number, style: 'long' | 'short' = 'long'): string {
  return new Date(2000, month, 1).toLocaleDateString('en-US', { month: style })
}

/** "Dec 4, 2026", or "Dec 4" when `withYear` is false. */
export function formatDay(iso: string, withYear = true): string {
  return toLocalDate(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

/**
 * Reads a date from a reading-app export: Goodreads "2023/06/01", StoryGraph "2023/06/01" or a
 * range like "2023/05/01-2023/06/01" (the last date wins).
 */
export function parseExportDate(value: string | undefined): string | undefined {
  const matches = [...(value ?? '').matchAll(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/g)]
  const last = matches.at(-1)
  if (!last) return undefined
  const iso = `${last[1]}-${last[2].padStart(2, '0')}-${last[3].padStart(2, '0')}`
  return isISODate(iso) ? iso : undefined
}
