/**
 * Phone layout for tables (FR-0259). Below 640 px wide a table in a
 * `.table-wrap` (not chart data tables or legal previews) is shown as a stack
 * of cards, one per row (see styles.css). Each cell
 * then needs its column name beside it, so this copies every column heading
 * into the cells of that column as `data-label`. One observer in the shell
 * covers every page, including rows that load or change later.
 */

/** Keep in step with the phone rules in styles.css. */
const STACKED = '.table-wrap:not(.table-wrap--chart):not(.legal-preview__table) > table.table'

function labelTable(table: HTMLTableElement): void {
  const headings = table.tHead?.rows[0]?.cells
  if (headings === undefined) return
  const labels = Array.from(headings, (cell) => (cell.classList.contains('select-cell') ? '' : cell.textContent?.trim() ?? ''))
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      Array.from(row.cells).forEach((cell, index) => {
        const label = labels[index] ?? ''
        if (cell.dataset.label !== label) cell.dataset.label = label
      })
    }
  }
}

function labelAll(root: ParentNode): void {
  root.querySelectorAll<HTMLTableElement>(STACKED).forEach(labelTable)
}

/** Keeps the labels current under `root`; returns the function that stops it. */
export function watchStackedTables(root: HTMLElement): () => void {
  labelAll(root)
  let queued = false
  const observer = new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      labelAll(root)
    })
  })
  observer.observe(root, { childList: true, subtree: true })
  return () => observer.disconnect()
}
