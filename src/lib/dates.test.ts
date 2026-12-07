import { describe, expect, it } from 'vitest'
import { formatDay, isISODate, monthOf, parseExportDate, todayISO, yearOf } from './dates'

describe('dates', () => {
  it('formats today as a local calendar date', () => {
    expect(todayISO(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05')
    expect(todayISO(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01')
  })

  it('reads years, months and display dates without shifting time zones', () => {
    expect(yearOf('2025-12-31')).toBe(2025)
    expect(monthOf('2025-03-09')).toBe(2)
    expect(formatDay('2026-01-01')).toBe('Jan 1, 2026')
    expect(formatDay('2026-01-01', false)).toBe('Jan 1')
  })

  it('validates real dates only', () => {
    expect(isISODate('2024-02-29')).toBe(true)
    expect(isISODate('2025-02-29')).toBe(false)
    expect(isISODate('2025-1-5')).toBe(false)
    expect(isISODate(undefined)).toBe(false)
  })

  it.each([
    ['2023/06/01', '2023-06-01'],
    ['2023/5/7', '2023-05-07'],
    ['2023/05/01-2023/06/14', '2023-06-14'],
    ['', undefined],
    ['not a date', undefined],
    ['2023/13/40', undefined],
  ])('parses export date %j', (input, expected) => expect(parseExportDate(input)).toBe(expected))
})
