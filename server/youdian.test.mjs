import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { init } from './index.mjs'
import { createCatalog } from './catalog.mjs'
import { readYoudian } from './youdian.mjs'

const fixture = new URL('../public/hero/stardew.webp', import.meta.url)
function makeDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'duoplay-covers-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('only unambiguous local images match exact stable IDs after merging', (t) => {
  const dir = makeDir(t)
  assert.equal(readYoudian(join(dir, 'absent')).size, 0)
  for (const name of ['wonder_103401.webp', 'silk_24.jpg', 'za_5.png', 'za_9.jpg', 'bad_x.png', 'bad_10.svg'])
    copyFileSync(fixture, join(dir, name))
  const index = readYoudian(dir)
  assert.equal(index.size, 2)
  const before = createCatalog([], [], '', undefined, new Map())
  const after = createCatalog([], [{ id: 'wonder', title: '自定义' }], '', undefined, index)
  assert.deepEqual([...after.games.keys()], [...before.games.keys()])
  assert.equal(after.games.get('silk').art, before.games.get('silk').art)
  assert.equal(after.games.get('za').art, null)
  const g = after.games.get('wonder')
  assert.equal(g.artSource, 'https://db.youdian.games/games/103401')
  assert.deepEqual(
    after.library(new URLSearchParams('art=youdian'), new Set()).items.map((item) => item.id),
    ['wonder'],
  )
  assert.equal(after.manageGames.find((x) => x.id === 'wonder').art, g.art)
  assert.equal(after.library(new URLSearchParams('saved=1'), new Set(['wonder'])).items[0].art, g.art)
})
test('local images are served only when mapped to a visible game, with private cache validation', async (t) => {
  const dir = makeDir(t)
  for (const file of ['wonder_103401.webp', 'unused_55.webp']) copyFileSync(fixture, join(dir, file))
  const s = init({ dbFile: ':memory:', artworkDir: dir })
  t.after(() => new Promise((resolve) => s.close(resolve)))
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  const url = 'http://127.0.0.1:' + s.address().port
  const g = await (await fetch(url + '/api/games/wonder')).json()
  assert.equal(g.art, '/api/youdian/wonder_103401.webp')
  const res = await fetch(url + g.art)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'image/webp')
  assert.match(res.headers.get('cache-control'), /private/)
  assert.equal(Buffer.from(await res.arrayBuffer()).toString('ascii', 8, 12), 'WEBP')
  assert.equal(
    (await fetch(url + g.art, { headers: { 'if-none-match': res.headers.get('etag') } })).status,
    304,
  )
  assert.equal((await fetch(url + '/api/youdian/unused_55.webp')).status, 404)
  assert.equal((await fetch(url + '/api/youdian/wonder_77.webp')).status, 404)
  assert.equal((await fetch(url + g.art, { method: 'POST' })).status, 405)
})
