/** Lowercased, accent- and punctuation-free form used for duplicate detection. */
export function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function bookKey(title: string, author: string): string {
  return `${normalizeForMatch(title)}|${normalizeForMatch(author)}`
}
