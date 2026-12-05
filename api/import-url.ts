import { extractBooks } from '../server/extractBooks.js'
import { errorJson, json, readJson, rejectCrossSite, requireViewer } from '../server/http.js'
import { importNytList, nytListFromUrl } from '../server/nyt.js'
import { fetchPublicPage, parsePublicUrl, UnsafeUrlError } from '../server/safeFetch.js'

/** POST { url } -> books found on that page (structured data, NYT API) or its text for client-side parsing. */
export async function POST(request: Request): Promise<Response> {
  const refused = rejectCrossSite(request)
  if (refused) return refused
  const viewer = await requireViewer(request)
  if (viewer instanceof Response) return viewer

  const body = await readJson<{ url?: unknown }>(request, 4_000)
  if (body instanceof Response) return body
  if (typeof body.url !== 'string' || body.url.length > 2_000) return errorJson('Send a link to import.', 400)

  try {
    const url = parsePublicUrl(body.url.trim())
    const nyt = nytListFromUrl(url)
    if (nyt) {
      const result = await importNytList(nyt)
      return json({ source: 'nyt', pageTitle: result.listName, books: result.books, text: '', sample: result.sample })
    }
    if (/(^|\.)(instagram|tiktok)\.com$/.test(url.hostname)) {
      return errorJson('Instagram and TikTok need a login to view posts. Screenshot the post and import that instead.', 422)
    }
    const page = await fetchPublicPage(url.toString())
    const extracted = extractBooks(page.body)
    return json({ source: 'page', ...extracted, sample: false })
  } catch (error) {
    // Blocked addresses surface from the socket lookup as fetch's TypeError cause.
    const cause = error instanceof Error ? error.cause : undefined
    if (error instanceof UnsafeUrlError) return errorJson(error.message, 400)
    if (cause instanceof UnsafeUrlError || (cause as { code?: string })?.code === 'EBLOCKED') {
      return errorJson(new UnsafeUrlError().message, 400)
    }
    const message = error instanceof Error && error.name !== 'TypeError' ? error.message : 'Couldn’t load that page.'
    return errorJson(message, 502)
  }
}
