/** Helpers for the term and policy pages (DEC-0071); the renderer is legal-text.tsx. */

const TOKEN = /\{\{\s*[a-z0-9_]+\s*\}\}/

/** Stable anchors for the table of contents: "2. The free trial" → "the-free-trial". */
export function sectionAnchors(headings: string[]): string[] {
  const seen = new Map<string, number>()
  return headings.map((heading) => {
    const base = heading.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/^\d+[.)]\s*/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section'
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return `sec-${count === 0 ? base : `${base}-${count + 1}`}`
  })
}

/** Whether any section uses a {{token}} (only then are the plans fetched). */
export function usesTokens(bodies: string[]): boolean {
  return bodies.some((body) => TOKEN.test(body))
}
