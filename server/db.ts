import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import type { PGlite } from '@electric-sql/pglite'

// Postgres when the host provides DATABASE_URL; otherwise an in-memory PGlite
// (local dev and tests) with migrations applied, so nothing needs setting up.
const databaseUrl = process.env.DATABASE_URL?.trim() ?? ''

const globals = globalThis as typeof globalThis & { __tbrPool?: pg.Pool; __tbrLocal?: Promise<PGlite> }

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== '') {
    globals.__tbrPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 })
    return (await globals.__tbrPool.query(text, params)).rows as T[]
  }
  globals.__tbrLocal ??= startLocal().catch((error: unknown) => {
    globals.__tbrLocal = undefined
    throw error
  })
  return (await (await globals.__tbrLocal).query<T>(text, params)).rows
}

async function startLocal(): Promise<PGlite> {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  const files = (await readdir('migrations').catch(() => [])).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, 'utf8'))
  }
  return db
}
