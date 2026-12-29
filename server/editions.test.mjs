import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { monitor } from './monitor.mjs'
import { init } from './index.mjs'
import { repoURL, canonical } from './editions.mjs'
import { createCatalog } from './catalog.mjs'

test('real Bili releases form one option per author, with its own timeline and latest video', (t) => {
  const m = monitor(':memory:')
  t.after(() => m.close())
  const game = m.catalog.games.get('stardew')
  const why = game.options.findIndex((o) => o.mid === '2189191')
  const o = game.options[why]
  assert.equal(o.author, '愈鼎')
  assert.equal(game.options.filter((v) => v.mid === '2189191').length, 1)
  assert.equal(o.target, 'https://www.bilibili.com/video/BV1QGUJz1EnZ/')
  const entries = m.history(game, why, new URLSearchParams()).items
  assert.deepEqual(
    entries.map((x) => x.bv),
    ['BV1QGUJz1EnZ', 'BV1yjUVzUEzF', 'BV1tWUYz1E1b'],
  )
  assert(entries.every((e) => e.note.length > 10 && e.url.endsWith(e.bv + '/')))
  const rg = game.options.find((x) => x.author === 'Blood_roc')
  assert.equal(rg.target, 'https://github.com/LPF970915/Stardew-Valley-for-RGDSplus/releases')
  assert.equal(rg.video, 'https://www.bilibili.com/video/BV1mUpU6VEJD/')
  assert.equal(
    m.catalog.library(new URLSearchParams('q=愈鼎'), new Set()).items.filter((g) => g.id === 'stardew')
      .length,
    1,
  )
  assert.equal(m.catalog.library(new URLSearchParams('q=星露谷物语'), new Set()).total, 1)
})

test('author games participate in library search and filters, compilations refer to the correct original', () => {
  const cat = createCatalog()
  const rows = cat.library(new URLSearchParams('project=bili-only'), new Set())
  assert.equal(rows.total, 6)
  assert(
    rows.items.every((g) => g.videoOnly && cat.games.get(g.id).options.every((o) => o.origin === 'bilibili')),
  )
  assert.equal(cat.games.get('pal3').options[0].origin, 'github')
  assert.equal(cat.games.get('pal3a').options[0].origin, 'github')
  assert(cat.library(new URLSearchParams('q=仙剑三'), new Set()).items.some((g) => g.id === 'pal3'))
  assert.equal(cat.library(new URLSearchParams('q=饥荒'), new Set()).total, 1)
  assert.equal(cat.games.get('dont-starve').options[0].video, 'https://www.bilibili.com/video/BV1uT2WzUECM/')
  assert(!cat.library(new URLSearchParams('q=游典'), new Set()).total)
  assert.equal(cat.library(new URLSearchParams('project=bilibili&system=Switch&q=以撒'), new Set()).total, 0)
})

test('reviewing a release can create a game, attach a second author, or retract it without stranding favorites', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'duoplay-editions-'))
  const file = join(dir, 'catalog.sqlite')
  let m = monitor(file)
  t.after(() => {
    m.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const lookup = () => m.catalog.library(new URLSearchParams('q=星海测试'), new Set()).items
  const post = (bv) => m.bili.snapshot().items.find((v) => v.bv === bv)
  const input = { name: '测试作者版', note: '下屏地图', github: '' }
  const a = post('BV1nV2KzDELC'),
    b = post('BV1XA2WzHEAd')
  const first = { ...a, newGames: [{ title: '星海测试', system: 'PC' }], adapter: input }
  assert.throws(() => m.bili.save({ ...a, adapter: input }), /关联/)
  assert.throws(
    () => m.bili.save({ ...first, adapter: { ...input, github: 'https://notgithub.invalid/owner/game' } }),
    /GitHub/,
  )
  assert.equal(lookup().length, 0)
  m.bili.save(first)
  assert.equal(lookup().length, 1)
  const id = lookup()[0].id
  assert.match(id, /^author-/)
  m.bili.save({
    ...b,
    newGames: [{ title: '星海 测试', system: 'PC' }],
    adapter: { ...input, github: 'https://github.com/example/port/releases' },
  })
  assert.equal(lookup().length, 1)
  assert.equal(lookup()[0].count, 2)
  m.edit({ id, title: '', aliases: 'testlocal', hidden: true })
  assert.equal(lookup().length, 0)
  m.edit({ id, title: '', aliases: 'testlocal', hidden: false })
  m.close()
  m = monitor(file)
  assert.equal(m.catalog.games.get(id).options.length, 2)
  m.bili.save({ ...post(a.bv), state: 'pending' })
  assert.equal(lookup()[0].count, 1)
  m.bili.save({ ...post(b.bv), state: 'pending' })
  assert.equal(lookup().length, 0)
  m.bili.save({ ...post(a.bv), state: 'published' })
  assert.equal(lookup()[0].id, id)
  assert.equal(m.catalog.games.get(id).options[0].author, a.author)
  m.bili.save({ ...post(a.bv), adapter: null })
  assert.equal(lookup().length, 0)
})

test('withdrawn author updates fall back to that author’s preceding version', (t) => {
  const m = monitor(':memory:')
  t.after(() => m.close())
  const row = m.bili.snapshot().items.find((x) => x.bv === 'BV1QGUJz1EnZ')
  m.bili.save({ ...row, state: 'pending' })
  assert.equal(m.catalog.games.get('stardew').options.find((x) => x.mid === row.mid).version, '1.0.3')
  assert.equal(
    m.catalog.games.get('stardew').options.find((x) => x.mid === row.mid).target,
    'https://www.bilibili.com/video/BV1yjUVzUEzF/',
  )
  m.bili.save(row)
  assert.equal(m.catalog.games.get('stardew').options.find((x) => x.mid === row.mid).version, '1.1.1')
})
test('only verified format GitHub repositories are accepted, other URLs cannot be injected', () => {
  assert.equal(
    repoURL('https://github.com/example/port/releases/'),
    'https://github.com/example/port/releases',
  )
  for (const u of [
    'https://github.com/org/..',
    'https://github.com.evil.example/x/y',
    'https://x@github.com/x/y',
    'https://example.org/',
    'https://github.com/x/y/pulls',
    'https://www.bilibili.com/video/BV1tM2HzgEWE/',
  ])
    assert.throws(() => repoURL(u))
})
test('same title across systems has one detail page, working old links and removable old favorites', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'duoplay-old-'))
  const file = join(dir, 'old.db')
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE favorites(viewer TEXT,game TEXT,PRIMARY KEY(viewer,game))')
  const viewer = 'ab5827c4-87b9-471d-8f90-453201033dcd'
  const old = 'game-0d56bcb756c8'
  db.prepare('INSERT INTO favorites VALUES(?,?)').run(viewer, old)
  db.close()
  const s = init({ dbFile: file })
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  t.after(async () => {
    await new Promise((ok) => s.close(ok))
    rmSync(dir, { recursive: true, force: true })
  })
  const get = async (path, method = 'GET') =>
    (
      await fetch('http://127.0.0.1:' + s.address().port + '/api/' + path, {
        method,
        headers: { cookie: 'duoplay=' + viewer },
      })
    ).json()
  assert.equal(canonical(old), 'p3p')
  assert.deepEqual((await get('overview')).saved, ['p3p'])
  const title = await get('games/' + old)
  assert.equal(title.id, 'p3p')
  assert.deepEqual(title.systems, ['Switch', 'PSP'])
  for (const system of title.systems)
    assert.equal((await get('games?q=Persona+3+Portable&system=' + system)).total, 1)
  assert.deepEqual((await get('saved/p3p', 'DELETE')).saved, [])
})
