import { sql } from './db.js'

/** Rows per viewer, books and deletion tombstones together. Far beyond any personal library. */
export const MAX_ROWS_PER_VIEWER = 50_000

export interface Change {
  id: string
  data: unknown
  updatedAt: string
  deleted: boolean
}

export type SaveResult = { ok: true; applied: number } | { ok: false; reason: 'full'; limit: number }

function isWebLink(value: string): boolean {
  try {
    const { protocol } = new URL(value.trim())
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

/** Drops a source link that isn't http(s), so stored data can't carry a javascript: or data: URL. */
export function cleanBook(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const book = data as Record<string, unknown>
  if (book.sourceUrl === undefined) return data
  if (typeof book.sourceUrl === 'string' && isWebLink(book.sourceUrl)) return data
  const { sourceUrl: _dropped, ...rest } = book
  return rest
}

/** Applies changes last-write-wins in one statement, refusing ones that would grow past `limit` rows. */
export async function saveChanges(owner: string, changes: Change[], limit = MAX_ROWS_PER_VIEWER): Promise<SaveResult> {
  const latest = new Map<string, Change>()
  for (const c of changes) {
    const seen = latest.get(c.id)
    if (!seen || Date.parse(c.updatedAt) > Date.parse(seen.updatedAt)) latest.set(c.id, c)
  }
  const unique = [...latest.values()]
  if (unique.length === 0) return { ok: true, applied: 0 }

  const [{ total, existing }] = await sql<{ total: number; existing: number }>(
    `select count(*)::int as total,
            count(*) filter (where id in (select jsonb_array_elements_text($2::jsonb)))::int as existing
       from books where owner = $1`,
    [owner, JSON.stringify(unique.map((c) => c.id))],
  )
  if (total + unique.length - existing > limit) return { ok: false, reason: 'full', limit }

  const rows = unique.map((c) => ({
    id: c.id,
    data: c.deleted ? null : cleanBook(c.data),
    updated_at: c.updatedAt,
    deleted: c.deleted,
  }))
  await sql(
    `insert into books (owner, id, data, updated_at, deleted)
     select $1, r.id, r.data, r.updated_at, r.deleted
       from jsonb_to_recordset($2::jsonb) as r(id text, data jsonb, updated_at timestamptz, deleted boolean)
     on conflict (owner, id) do update
       set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted
       where books.updated_at < excluded.updated_at`,
    [owner, JSON.stringify(rows)],
  )
  return { ok: true, applied: unique.length }
}
