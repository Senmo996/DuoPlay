import { readFileSync } from 'node:fs'
import { createCatalog } from '../server/catalog.mjs'
import { bundledEditions, equivalents } from '../server/editions.mjs'
import { sources, tagUrl } from '../server/github.mjs'
import { gameHistory } from '../server/timeline.mjs'

// Only the reviewed, version-controlled catalogs and release index are published.
// No database, user edits, local art, moderation queues or browser identifiers.
export function buildSnapshot() {
  const editions = bundledEditions()
  const { games, overview, sorted, ids } = createCatalog([], [], '', editions, new Map(), false)
  // Link only to public game pages. Never copy personal artwork or signed images.
  const pages = JSON.parse(readFileSync(new URL('../data/cover-pages.json', import.meta.url), 'utf8'))
  const page = (id) =>
    Number.isSafeInteger(pages[id]) ? 'https://db.youdian.games/games/' + pages[id] : undefined
  for (const game of sorted) {
    game.coverPage = page(game.id)
    for (const option of game.options) if (option.workId) option.coverPage = page(option.workId)
  }
  const videos = editions.posts
    .map((v) => ({
      ...v,
      gameTitles: v.games.map((id) => games.get(id)?.title || id),
      projectTitles: v.projects.map((id) => overview.projects.find((p) => p.id === id)?.name || id),
    }))
    .sort((a, b) => b.time.localeCompare(a.time))
  const catalog = {
    overview: { ...overview, videos },
    games: sorted,
    search: Object.fromEntries(ids),
    redirects: Object.fromEntries(equivalents),
  }
  const index = JSON.parse(readFileSync(new URL('../data/release-index.json', import.meta.url), 'utf8'))
  const releases = new Map(
    sources.map(({ id, repo }) => [
      id,
      (index[id] || []).map(([tag, at, pre, title, assets = []]) => ({
        tag,
        at,
        pre: !!pre,
        title: title || tag,
        assets,
        note: '',
        url: tagUrl(repo, tag),
      })),
    ]),
  )
  const read = (id) => [...(releases.get(id) || [])]
  const entries = [],
    seen = new Map()
  function reference(item) {
    const key = JSON.stringify(item)
    if (!seen.has(key)) {
      seen.set(key, entries.length)
      entries.push(item)
    }
    return seen.get(key)
  }
  // Many games share a project's history. Store each entry once.
  const timelines = {}
  for (const game of sorted) {
    timelines[game.id] = game.options.map((o, ix) => {
      const scopes = { game: [], project: [] }
      for (const scope of ['game', 'project']) {
        const params = new URLSearchParams({ scope })
        const list = scopes[scope]
        do {
          params.set('offset', String(list.length))
          const page = gameHistory(game, ix, read, params, [])
          list.push(...page.items.map(reference))
          if (list.length >= page[scope] || !page.items.length) break
        } while (true)
      }
      return scopes
    })
  }
  return { catalog, history: { entries, timelines } }
}
