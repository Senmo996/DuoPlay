import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSnapshot } from '../scripts/pages-data.mjs'
import { queryLibrary } from '../shared/library.mjs'

test('Pages is built only from public data and has no dependency on the local service', () => {
  const { catalog, history } = buildSnapshot()
  const raw = JSON.stringify({ catalog, history })
  assert.doesNotMatch(
    raw,
    /\/api\/|127\.0\.0\.1|localhost:|\.sqlite|\.local\/|[?&](Signature|Policy|Key-Pair-Id)=/,
  )
  assert.equal(catalog.games.length, catalog.overview.total)
  assert.equal(
    catalog.games.reduce((n, g) => n + g.options.length, 0),
    catalog.overview.variants,
  )
  assert.equal(catalog.overview.saved, undefined)
  const index = new Map(Object.entries(catalog.search))
  const id = catalog.redirects['game-1c14379372f6']
  for (const q of ['地球冒险 3', 'Mother 3']) {
    const result = queryLibrary(catalog.games, index, new URLSearchParams({ q, saved: '1' }), new Set([id]))
    assert.deepEqual(
      result.items.map((g) => g.id),
      [id],
    )
  }
  for (const g of catalog.games) {
    assert.equal(history.timelines[g.id].length, g.options.length)
    for (const entry of [g, ...g.options]) {
      for (const src of [entry.art, entry.coverPage, entry.preview, entry.screen].filter(Boolean)) {
        assert.match(src, /^https:\/\//)
      }
    }
  }
  for (const entry of history.entries)
    assert.match(entry.url, /^https:\/\/(github\.com|www\.bilibili\.com)\//)
  assert.ok(history.timelines.silk[0].game.length > 1)
})
