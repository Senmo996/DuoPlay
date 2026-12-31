import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
    for (const entry of [g, ...g.options, ...(g.boxes || [])]) {
      if (entry.art) assert.match(entry.art, /^(https:\/\/|\.\/boxart\/[1-9]\d*\.webp$)/)
      for (const src of [entry.artSource, entry.coverPage, entry.preview, entry.screen].filter(Boolean)) {
        assert.match(src, /^https:\/\//)
      }
    }
  }
  for (const entry of history.entries)
    assert.match(entry.url, /^https:\/\/(github\.com|www\.bilibili\.com)\//)
  assert.ok(history.timelines.silk[0].game.length > 1)
})

test('Pages ships referenced edition covers, including multi-game packs and platform switches', () => {
  const { catalog, covers } = buildSnapshot()
  const used = new Set()
  for (const game of catalog.games) {
    for (const item of [game, ...game.options, ...(game.boxes || [])]) {
      if (!item.art?.startsWith('./boxart/')) continue
      const edition = item.art.match(/^\.\/boxart\/([1-9]\d*)\.webp$/)[1]
      assert.equal(item.artSource, 'https://db.youdian.games/games/' + edition)
      used.add(item.art)
    }
  }
  assert.deepEqual(used, new Set([...covers.values()].map((item) => item.art)))
  for (const file of used) {
    const img = readFileSync(new URL('../data/' + file, import.meta.url))
    assert.equal(img.toString('ascii', 0, 4), 'RIFF', file)
    assert.equal(img.toString('ascii', 8, 12), 'WEBP', file)
    assert.equal(img.readUInt32LE(4) + 8, img.length, file)
  }
  const emerald = catalog.games.find((g) => g.id === 'emerald')
  assert.equal(emerald.art, './boxart/42969.webp')
  const bundle = catalog.games.find((g) => g.id === 'game-43911c93227d')
  assert.equal(bundle.boxes.length, 3)
  assert.equal(bundle.boxes[2].art, emerald.art)
  const game = catalog.games.find((g) => g.id === 'game-2ac469d8f4ff')
  assert.equal(game.art, './boxart/47219.webp')
  const { items } = queryLibrary(
    catalog.games,
    new Map(Object.entries(catalog.search)),
    new URLSearchParams('q=Super+Mario+World&system=GBA'),
    new Set(),
  )
  assert.equal(items[0].art, './boxart/43055.webp')
})
