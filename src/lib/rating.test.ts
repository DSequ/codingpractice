import { describe, expect, it } from 'vitest'
import { formatRating, normalizeRating } from './rating'

describe('normalizeRating', () => {
  it.each([
    [4, 4],
    ['3.5', 3.5],
    [4.25, 4.5],
    [4.2, 4],
    [0.3, 0.5],
    [7, 5],
  ])('rounds %s to %s', (input, expected) => expect(normalizeRating(input)).toBe(expected))

  it.each([0, '0', '', '  ', 'n/a', -1, NaN, null, undefined])('treats %s as unrated', (input) =>
    expect(normalizeRating(input)).toBeUndefined(),
  )
})

describe('formatRating', () => {
  it('reads naturally', () => {
    expect(formatRating(undefined)).toBe('Not rated')
    expect(formatRating(1)).toBe('1 star')
    expect(formatRating(3.5)).toBe('3.5 stars')
  })
})
