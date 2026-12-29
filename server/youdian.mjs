import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Personal artwork stays outside the public build. The name records both the
// canonical DuoPlay ID and the exact Youdian edition, never CDN credentials.
export const coverDir = fileURLToPath(new URL('../.local/youdian', import.meta.url))

export function readYoudian(dir = coverDir) {
  let files
  try {
    files = readdirSync(dir, { withFileTypes: true })
  } catch (e) {
    if (e.code === 'ENOENT') return new Map()
    throw e
  }
  const covers = new Map()
  const ambiguous = new Set()
  for (const file of files) {
    if (!file.isFile()) continue
    const match = /^([a-z0-9-]+)_([1-9]\d{0,11})\.(webp|jpe?g|png)$/.exec(file.name)
    if (!match) continue
    const [, id, edition] = match
    if (covers.has(id)) ambiguous.add(id)
    covers.set(id, {
      art: '/api/youdian/' + file.name,
      artSource: 'https://db.youdian.games/games/' + edition,
    })
  }
  // Do not silently pick between two editions of the same work.
  for (const id of ambiguous) covers.delete(id)
  return covers
}
