import { sql } from '../server/db.js'
import { errorJson, json, readJson, rejectCrossSite, requireViewer } from '../server/http.js'

/**
 * Sync endpoint for the signed-in viewer's library.
 *   GET  -> every row (books and deletion tombstones) with its last-modified time
 *   POST -> { changes: [{ id, data, updatedAt, deleted }] }, applied last-write-wins
 */

const MAX_CHANGES = 2000
const MAX_BOOK_BYTES = 20_000
const MAX_BODY_BYTES = 8_000_000

interface Row {
  id: string
  data: unknown
  updated_at: Date | string
  deleted: boolean
}

interface Change {
  id: string
  data: unknown
  updatedAt: string
  deleted: boolean
}

export async function GET(request: Request): Promise<Response> {
  const viewer = await requireViewer(request)
  if (viewer instanceof Response) return viewer
  const rows = await sql<Row>('select id, data, updated_at, deleted from books where owner = $1', [viewer.owner])
  return json({
    viewer: { name: viewer.identity.name },
    books: rows.map((r) => ({
      id: r.id,
      data: r.deleted ? null : r.data,
      updatedAt: new Date(r.updated_at).toISOString(),
      deleted: r.deleted,
    })),
  })
}

function validChange(c: unknown): c is Change {
  if (!c || typeof c !== 'object') return false
  const { id, updatedAt, deleted, data } = c as Record<string, unknown>
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= 100 &&
    typeof updatedAt === 'string' &&
    !Number.isNaN(Date.parse(updatedAt)) &&
    typeof deleted === 'boolean' &&
    (deleted || (typeof data === 'object' && data !== null && JSON.stringify(data).length <= MAX_BOOK_BYTES))
  )
}

export async function POST(request: Request): Promise<Response> {
  const refused = rejectCrossSite(request)
  if (refused) return refused
  const viewer = await requireViewer(request)
  if (viewer instanceof Response) return viewer

  const body = await readJson<{ changes?: unknown }>(request, MAX_BODY_BYTES)
  if (body instanceof Response) return body
  const changes = Array.isArray(body.changes) ? body.changes : null
  if (!changes || changes.length > MAX_CHANGES || !changes.every(validChange)) {
    return errorJson('Invalid changes.', 400)
  }

  for (const c of changes) {
    await sql(
      `insert into books (owner, id, data, updated_at, deleted)
       values ($1, $2, $3, $4, $5)
       on conflict (owner, id) do update
         set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted
         where books.updated_at < excluded.updated_at`,
      [viewer.owner, c.id, c.deleted ? null : JSON.stringify(c.data), c.updatedAt, c.deleted],
    )
  }
  return json({ applied: changes.length })
}
