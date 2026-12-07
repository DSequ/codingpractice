import { parse, type HTMLElement } from 'node-html-parser'

export interface ExtractedBook {
  title: string
  author: string
  coverUrl?: string
  raw: string
}

export interface ExtractedPage {
  pageTitle: string
  /** Structured matches (JSON-LD / schema.org microdata). Empty when the page has none. */
  books: ExtractedBook[]
  /** Main-content text for the free-text parser when there's no structured data. */
  text: string
}

const MAX_BOOKS = 300
const MAX_TEXT = 200_000
// "(The Hunger Games, #1)", "(National Book Award Finalist)", "(Reese's Book Club Pick)"
const TITLE_SUFFIX = /\s*\((?:[^()]*#\d+(?:\.\d+)?|[^()]*\b(?:award|finalist|winner|pick|edition|selection)\b[^()]*)\)\s*$/iu

/** Publisher tags like "Good Material: A Read with Jenna Pick" or "…: Reese's Book Club". */
const PROMO_SUFFIX = /\s*[:(]\s*(?:an?\s+)?[^:()]*\b(?:book club|read with jenna|club pick)\b[^:()]*\)?\s*$/iu

function cleanTitle(title: string): string {
  return title.replace(TITLE_SUFFIX, '').replace(PROMO_SUFFIX, '').replace(/\s+/g, ' ').trim()
}

function asArray<T>(value: T | T[] | undefined): T[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value]
}

function personName(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') return value.name
  return ''
}

function fromJsonLd(root: HTMLElement): ExtractedBook[] {
  const books: ExtractedBook[] = []
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node !== 'object') return
    const obj = node as Record<string, unknown>
    const types = asArray(obj['@type'] as string | string[] | undefined)
    if (types.includes('Book') && typeof obj.name === 'string') {
      const author = asArray(obj.author as unknown).map(personName).filter(Boolean).slice(0, 2).join(' & ')
      const image = asArray(obj.image as unknown).map((i) => (typeof i === 'string' ? i : personName(i)))[0]
      books.push({ title: cleanTitle(obj.name), author, coverUrl: image?.startsWith('https://') ? image : undefined, raw: 'Page data' })
    }
    Object.values(obj).forEach(visit)
  }
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.rawText))
    } catch {
      // Ignore malformed blocks; other extraction strategies still apply.
    }
  }
  return books
}

function fromMicrodata(root: HTMLElement): ExtractedBook[] {
  return root.querySelectorAll('[itemtype*="schema.org/Book"]').flatMap((el) => {
    const titleEl = el
      .querySelectorAll('[itemprop="name"]')
      .find((n) => n.parentNode && n.parentNode.closest('[itemscope]') === el)
    const title = titleEl?.text.trim()
    if (!title) return []
    const authorEl = el.querySelector('[itemprop="author"] [itemprop="name"]') ?? el.querySelector('[itemprop="author"]')
    return [{ title: cleanTitle(title), author: authorEl?.text.replace(/\s+/g, ' ').trim() ?? '', raw: 'Page data' }]
  })
}

// First line only: cells often list alternate titles or translations on extra lines.
const cellText = (el: HTMLElement) =>
  (el.structuredText.split('\n').find((l) => l.trim()) ?? '').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim()

/** Tables with "Title"/"Book" and "Author" header columns (common on Wikipedia and award lists). */
function fromTables(root: HTMLElement): ExtractedBook[] {
  return root.querySelectorAll('table').flatMap((table) => {
    const rows = table.querySelectorAll('tr')
    const header = rows[0]?.querySelectorAll('th, td').map(cellText) ?? []
    const titleCol = header.findIndex((h) => /^(?:title|book|novel|work)s?\b/i.test(h))
    const authorCol = header.findIndex((h) => /^(?:author|writer)s?\b/i.test(h))
    if (titleCol < 0 || authorCol < 0) return []
    return rows.slice(1).flatMap((row) => {
      const cells = row.querySelectorAll('th, td')
      // Skip rows whose cells are merged (rowspan) and no longer line up with the header.
      if (cells.length !== header.length) return []
      const title = cellText(cells[titleCol])
      const author = cellText(cells[authorCol])
      return title ? [{ title: cleanTitle(title), author, raw: 'Table on page' }] : []
    })
  })
}

function mainText(root: HTMLElement): string {
  for (const el of root.querySelectorAll('script, style, noscript, nav, header, footer, aside, form, svg, iframe')) {
    el.remove()
  }
  const main = root.querySelector('main') ?? root.querySelector('article') ?? root.querySelector('body') ?? root
  return main.structuredText
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_TEXT)
}

export function extractBooks(html: string): ExtractedPage {
  const root = parse(html)
  const pageTitle = root.querySelector('title')?.text.trim() ?? ''
  const seen = new Set<string>()
  const books = [...fromJsonLd(root), ...fromMicrodata(root), ...fromTables(root)].filter((b) => {
    const key = `${b.title.toLowerCase()}|${b.author.toLowerCase()}`
    if (!b.title || seen.has(key)) return false
    seen.add(key)
    return true
  })
  return {
    pageTitle,
    books: books.slice(0, MAX_BOOKS),
    text: books.length > 0 ? '' : mainText(root),
  }
}
