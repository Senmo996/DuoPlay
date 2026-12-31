import { readFileSync } from 'node:fs'
import { createCatalog } from '../server/catalog.mjs'
import { bundledEditions, equivalents } from '../server/editions.mjs'
import { sources, tagUrl } from '../server/github.mjs'
import { gameHistory } from '../server/timeline.mjs'

// Public thumbnails are a separate set. Never read the live server's private
// artwork map or expose /api/youdian URLs in the static site.
const pages = JSON.parse(readFileSync(new URL('../data/cover-pages.json', import.meta.url), 'utf8'))
function pageCovers() {
  const art = new Map()
  for (const [id, edition] of Object.entries(pages)) {
    if (!Number.isSafeInteger(edition) || edition < 1) throw new Error('Invalid cover edition for ' + id)
    art.set(id, {
      art: './boxart/' + edition + '.webp',
      artSource: 'https://db.youdian.games/games/' + edition,
    })
  }
  return art
}

export function buildSnapshot() {
  const editions = bundledEditions()
  const covers = pageCovers()
  const { games, overview, sorted, ids } = createCatalog([], [], '', editions, covers, false)
  for (const game of sorted) {
    game.coverPage = covers.get(game.id)?.artSource
    for (const option of game.options)
      if (option.workId) option.coverPage = covers.get(option.workId)?.artSource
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
  return { catalog, history: { entries, timelines }, covers }
}
