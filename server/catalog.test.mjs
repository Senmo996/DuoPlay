import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { init } from './index.mjs'
import { games, projects, library, github, overview } from './catalog.mjs'

test('GitHub sources stay restricted, Bili author editions link to their exact original video', () => {
  for (const g of games.values()) {
    assert.equal(g.options.length, g.count)
    for (const o of g.options) {
      if (o.origin === 'bilibili') {
        assert.match(o.mid, /^\d+$/)
        assert.match(o.videos[0].bv, /^BV[0-9a-zA-Z]{10}$/)
        assert.equal(o.target, 'https://www.bilibili.com/video/' + o.videos[0].bv + '/')
        assert.equal(o.source, o.target)
        assert(!o.label.includes('下载'))
      } else {
        assert.equal(o.origin, 'github')
        for (const url of [o.source, o.target, o.host].filter(Boolean))
          assert.equal(new URL(url).hostname, 'github.com')
      }
    }
  }
  for (const p of projects) assert.equal(new URL(p.repository).hostname, 'github.com')
  for (const c of overview.features) assert.ok(github(c.link))
  assert.throws(() => github('http://github.com/o/p'))
  assert.throws(() => github('https://github.com.evil.example/o/p'))
})
test('multi-project lookup, codes, aliases, version distinctions and empty results', () => {
  function find(q) {
    return library(new URLSearchParams(q), new Set())
  }
  assert.ok(find({ q: '月下' }).items.some((x) => x.count >= 2))
  assert.ok(find({ q: 'bpee', project: 'gbads' }).items.some((x) => x.title.includes('绿宝石')))
  assert.equal(find({ project: 'gbads', system: 'Switch' }).total, 0)
  assert.equal(find({ q: '王国之泪' }).total, 1)
  assert.equal(find({ q: '王国之泪' }).items[0].count, 3)
  assert.equal(games.get('totk').options.filter((o) => o.project === 'eden').length, 2)
  assert.equal(find({ saved: '1' }).total, 0)
  assert.equal(find({ limit: 20000 }).items.length, 60)
  assert.equal(find({ page: -2 }).page, 1)
  assert.equal(find({ project: 'gbads' }).total, 149)
})
test('favorites survive restarting the service and remain isolated per browser', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'duoplay-test-'))
  const dbFile = join(dir, 'saved.sqlite')
  let srv, url
  async function start() {
    srv = init({ dbFile })
    srv.listen(0, '127.0.0.1')
    await once(srv, 'listening')
    url = 'http://127.0.0.1:' + srv.address().port + '/api/'
  }
  const stop = () => new Promise((resolve) => srv.close(resolve))
  t.after(async () => {
    if (srv?.listening) await stop()
    rmSync(dir, { recursive: true, force: true })
  })
  await start()
  const page = await fetch(url + 'overview')
  const cookie = page.headers.get('set-cookie').split(';')[0]
  const send = (action, method = 'GET') => fetch(url + action, { method, headers: { cookie } })
  assert.equal((await page.json()).total, games.size)
  assert.equal((await send('saved/silk', 'PUT')).status, 200)
  await send('saved/silk', 'PUT')
  await stop()
  await start()
  assert.deepEqual((await (await send('overview')).json()).saved, ['silk'])
  assert.equal((await (await send('games?saved=1')).json()).total, 1)
  assert.deepEqual((await (await fetch(url + 'overview')).json()).saved, [])
  assert.equal((await send('games/unknown')).status, 404)
  assert.equal((await send('saved/unknown', 'PUT')).status, 404)
  assert.equal(
    (
      await fetch(url + 'saved/silk', {
        method: 'DELETE',
        headers: { cookie, origin: 'https://example.org' },
      })
    ).status,
    403,
  )
  assert.deepEqual((await (await send('saved/silk', 'DELETE')).json()).saved, [])
})
