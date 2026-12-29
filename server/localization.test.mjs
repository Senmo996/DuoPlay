import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { init } from './index.mjs'
import { games, library, createCatalog } from './catalog.mjs'
import { canonical, matchesTitle } from './editions.mjs'

const find = (q) => library(new URLSearchParams({ q }), new Set()).items
test('catalog titles are localized without losing upstream names or confusing installments', () => {
  for (const g of games.values()) {
    assert.match(g.title, /[\u3400-\u9fff]/u, g.english)
    assert(!g.art?.startsWith('/retro/'))
    assert(
      find(g.english).some((row) => row.id === g.id),
      g.english,
    )
    assert(
      find(g.title).some((row) => row.id === g.id),
      g.title,
    )
  }
  for (const names of [
    ['地球冒险3', 'Mother 3', 'Mother 3 (English fan translation)'],
    ['FF4', '最终幻想 IV', '最终幻想4', 'Final Fantasy IV Advance', 'FINAL FANTASY IV (Pixel Remaster)'],
    ['口袋妖怪 无界', 'Pokémon Unbound', 'Pokemon Unbound'],
    ['晓月圆舞曲', 'Castlevania: Aria of Sorrow', '恶魔城 晓月圆舞曲 俄语版'],
    ['洛克人EXE3', 'Mega Man Battle Network 3 Blue', '洛克人 EXE 3 蓝版／白版'],
  ]) {
    const id = find(names[0])[0].id
    for (const name of names)
      assert.deepEqual(
        find(name).map((g) => g.id),
        [id],
        name,
      )
  }
  assert.notEqual(find('宝可梦 火红')[0].id, find('宝可梦 叶绿')[0].id)
  assert.notEqual(find('洛克人 EXE 3')[0].id, find('洛克人 EXE 4')[0].id)
  assert.deepEqual(
    find('FF1').map((g) => g.id),
    ['ff1'],
  )
  assert.equal(find('DQ3')[0].title, '勇者斗恶龙 III')
  assert.equal(find('DQ3 HD-2D')[0].id, 'dq')
  assert.notEqual(find('超级马力欧世界')[0].id, find('耀西岛')[0].id)
  const work = games.get(find('地球冒险3')[0].id)
  assert(matchesTitle(work, 'Mother 3 (English fan translation)'))
  assert(!matchesTitle(work, 'MOTHER 1+2'))
  assert.equal(work.options.filter((o) => o.original?.startsWith('Mother 3')).length, 1)
})

test('verified shared bundles expose the matching boxes, never a gameplay screenshot', () => {
  const pairs = ['game-aef360dcf3f4', 'game-0b480e2dc717']
  const images = new Map(
    pairs.map((id, ix) => [
      id,
      { art: '/example/' + ix, artSource: 'https://db.youdian.games/games/' + (ix + 1) },
    ]),
  )
  const bundle = createCatalog([], [], '', undefined, images).games.get('game-c19dcc75ea72')
  assert.deepEqual(
    bundle.boxes.map((b) => b.art),
    ['/example/0', '/example/1'],
  )
  assert.equal(
    createCatalog([], [{ id: pairs[1], hidden: true }], '', undefined, images).games.get(bundle.id).art,
    null,
  )
})

test('old game IDs select the original platform, history and favorites after merging', async (t) => {
  const old = 'game-1359229e2127',
    id = 'game-2ac469d8f4ff'
  const dir = mkdtempSync(join(tmpdir(), 'duoplay-localized-'))
  const fixture = new URL('../public/hero/stardew.webp', import.meta.url)
  copyFileSync(fixture, join(dir, id + '_47219.webp'))
  copyFileSync(fixture, join(dir, old + '_43055.webp'))
  const s = init({ dbFile: ':memory:', artworkDir: dir })
  t.after(async () => {
    await new Promise((resolve) => s.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  const base = 'http://127.0.0.1:' + s.address().port
  const cookie = (await fetch(base + '/api/overview')).headers.get('set-cookie').split(';')[0]
  async function get(path, method = 'GET') {
    const r = await fetch(base + '/api/' + path, { method, headers: { cookie } })
    assert.equal(r.status, 200, path)
    return r.json()
  }
  const game = await get('games/' + old)
  assert.equal(canonical(old), id)
  assert.equal(game.id, id)
  const ix = game.options.findIndex((o) => o.workId === old)
  assert.equal(game.options[ix].platform, 'GBA')
  assert.equal(game.options[ix].artSource, 'https://db.youdian.games/games/43055')
  assert.equal((await fetch(base + game.options[ix].art)).status, 200)
  const gba = await get('games?system=GBA&q=Super+Mario+World')
  assert.equal(gba.items[0].art, game.options[ix].art)
  assert.deepEqual(await get('games/' + old + '/history'), await get('games/' + id + '/history?option=' + ix))
  assert.deepEqual((await get('saved/' + old, 'PUT')).saved, [id])
  assert.deepEqual((await get('saved/' + id, 'DELETE')).saved, [])
})
