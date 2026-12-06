import { describe, expect, it } from 'vitest'
import { safeLink } from './links'

describe('safeLink', () => {
  it('keeps http and https links', () => {
    expect(safeLink('https://www.instagram.com/p/abc/')).toBe('https://www.instagram.com/p/abc/')
    expect(safeLink('  http://example.com/list ')).toBe('http://example.com/list')
  })

  it('adds https:// to bare addresses', () => {
    expect(safeLink('instagram.com/p/abc')).toBe('https://instagram.com/p/abc')
    expect(safeLink('www.nytimes.com')).toBe('https://www.nytimes.com/')
  })

  it('refuses other schemes', () => {
    expect(safeLink('javascript:alert(1)')).toBeUndefined()
    expect(safeLink('JavaScript:alert(1)')).toBeUndefined()
    expect(safeLink(' javascript:alert(1)')).toBeUndefined()
    expect(safeLink('data:text/html,<script>alert(1)</script>')).toBeUndefined()
    expect(safeLink('vbscript:msgbox')).toBeUndefined()
    expect(safeLink('mailto:me@example.com')).toBeUndefined()
    expect(safeLink('//evil.example/path')).toBeUndefined()
  })

  it('refuses things that are not links', () => {
    expect(safeLink('')).toBeUndefined()
    expect(safeLink('my friend Ana')).toBeUndefined()
    expect(safeLink('bookstagram')).toBeUndefined()
    expect(safeLink(undefined)).toBeUndefined()
    expect(safeLink(42)).toBeUndefined()
  })
})
