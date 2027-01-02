/**
 * Renders the plain text of a term or policy section (DEC-0071). Staff write
 * it in the admin portal; nothing in it is HTML:
 * - a blank line starts a new paragraph;
 * - lines starting with "- " make a list;
 * - **bold** text;
 * - {{tokens}} take live plan values, so the terms never disagree with what is
 *   charged. {{plans_table}} and {{plan_highlights}} on a line of their own
 *   become the plan table and the short list of terms.
 * The admin portal keeps a copy of these rules for its preview
 * (admin/src/pages/legal-text.tsx).
 */

import { Fragment, type ReactNode } from 'react'

export type TokenValues = Record<string, string>
export type BlockRenderers = Record<string, () => ReactNode>

const INLINE = /(\*\*[^*]+\*\*|\{\{\s*[a-z0-9_]+\s*\}\})/g

function inline(text: string, values: TokenValues): ReactNode[] {
  return text.split(INLINE).filter((part) => part !== '').map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index}>{inline(part.slice(2, -2), values)}</strong>
    }
    const token = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(part)
    if (token !== null) {
      const value = values[token[1] ?? '']
      return <Fragment key={index}>{value ?? part}</Fragment>
    }
    return <Fragment key={index}>{part}</Fragment>
  })
}

/** The paragraphs, lists and blocks of one section body. */
export function LegalBody({ body, values, blocks }: { body: string; values: TokenValues; blocks: BlockRenderers }) {
  const chunks = body.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((chunk) => chunk.trim()).filter((chunk) => chunk !== '')
  const out: ReactNode[] = []
  chunks.forEach((chunk, chunkIndex) => {
    const block = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(chunk)
    const render = block !== null ? blocks[block[1] ?? ''] : undefined
    if (render !== undefined) {
      out.push(<Fragment key={chunkIndex}>{render()}</Fragment>)
      return
    }
    // Runs of "- " lines become a list; other lines join into a paragraph.
    let paragraph: string[] = []
    let list: string[] = []
    const flush = (key: string) => {
      if (paragraph.length > 0) out.push(<p key={`${key}p`}>{inline(paragraph.join(' '), values)}</p>)
      if (list.length > 0) out.push(<ul key={`${key}l`}>{list.map((item, index) => <li key={index}>{inline(item, values)}</li>)}</ul>)
      paragraph = []
      list = []
    }
    chunk.split('\n').forEach((raw, lineIndex) => {
      const line = raw.trim()
      if (line.startsWith('- ')) {
        if (paragraph.length > 0) flush(`${chunkIndex}-${lineIndex}`)
        list.push(line.slice(2))
      } else if (line !== '') {
        if (list.length > 0) flush(`${chunkIndex}-${lineIndex}`)
        paragraph.push(line)
      }
    })
    flush(`${chunkIndex}-end`)
  })
  return <>{out}</>
}
