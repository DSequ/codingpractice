/**
 * Returns `value` as an http(s) URL, or undefined when it isn't a web link.
 * A bare address like "instagram.com/p/abc" gets https:// added; anything with
 * another scheme (javascript:, data:, mailto:, …) is refused, so it never becomes an href.
 */
export function safeLink(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (text === '' || /\s/.test(text)) return undefined
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(text)
  const candidate = hasScheme ? text : /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(text) ? `https://${text}` : ''
  try {
    const url = new URL(candidate)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}
