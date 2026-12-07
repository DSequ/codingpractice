import { sql } from '../server/db.js'
import { errorJson, json, readJson, rejectCrossSite, requireViewer } from '../server/http.js'
import { saveChanges, type Change } from '../server/library.js'

/**
 * Sync endpoint for the signed-in viewer's library.
 *   GET  -> every row (books and deletion tombstones) with its last-modified time
 *   POST -> { changes: [{ id, data, updatedAt, deleted }] }, applied last-write-wins;
 *           507 when the viewer's library would pass MAX_ROWS_PER_VIEWER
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
  if (!changes || changes.length > MAX_CHANGES) return errorJson('Invalid changes.', 400)
  // One malformed or oversized book must not hold back the rest; report it so the client stops resending it.
  const valid = changes.filter(validChange)
  const skipped = changes
    .filter((c) => !validChange(c))
    .map((c) => (c as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === 'string')

  const result = await saveChanges(viewer.owner, valid)
  if (!result.ok) {
    return errorJson(`Your library is full (${result.limit.toLocaleString('en-US')} books and deletions).`, 507)
  }
  return json({ applied: result.applied, skipped })
}
