import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { init } from './index.mjs'
import { monitor } from './monitor.mjs'
import { seed, githubClient, sources, byId, releaseRecord, tagUrl } from './github.mjs'
import { parseManifest } from './parsers.mjs'

const history = new URLSearchParams()
function release(src, tag, pre = false, at = '2027-01-05T00:00:00Z') {
  const repo = byId.get(src).repo
  return {
    title: 'Test ' + tag,
    tag,
    pre,
    at,
    note: 'New map and item support.',
    assets: ['demo.apk'],
    url: tagUrl(repo, tag),
  }
}
function testStore(t, overrides = {}, more = {}) {
  const client = { releases: async () => [], manifest: async () => null, ...overrides }
  const m = monitor(':memory:', { client, ...more })
  t.after(() => m.close())
  return m
}
function gbaList(plus = '') {
  return (
    '| Game | Codes | Second screen | Patches |\n' +
    seed.matches
      .filter((x) => x[0] === 'gbads')
      .map(
        (x) =>
          '| ' + x[2] + ' | ' + String.fromCharCode(96) + 'ABCJ' + String.fromCharCode(96) + ' | map | |',
      )
      .join('\n') +
    plus
  )
}
const newGame =
  '\n| Demo Island | ' + String.fromCharCode(96) + 'DEMO' + String.fromCharCode(96) + ' | live map | |'
test('detect support without a release, review, show in search, undo and avoid duplicates', async (t) => {
  let source = gbaList()
  const m = testStore(t, { manifest: async () => source })
  const baseline = m.catalog.overview.total
  await m.run('gbads').finished
  assert.equal(m.snapshot().changes.length, 0)
  source += newGame
  await m.run('gbads').finished
  const c = m.snapshot().changes[0]
  assert.equal(c.title, 'Demo Island')
  assert.equal(c.state, 'pending')
  assert.equal(m.catalog.overview.total, baseline)
  m.decision(c.id, 'publish')
  const hit = m.catalog.library(new URLSearchParams('q=Demo+Island'), new Set())
  assert.equal(hit.total, 1)
  const g = m.catalog.games.get(hit.items[0].id)
  assert.equal(m.history(g, 0, history).items[0].scope, '收录记录')
  assert.equal(m.catalog.overview.total, baseline + 1)
  await m.run('gbads').finished
  assert.equal(m.snapshot().changes.length, 1)
  m.decision(c.id, 'undo')
  assert.equal(m.catalog.overview.total, baseline)
  m.decision(c.id, 'reopen')
  m.decision(c.id, 'ignore')
  assert.equal(m.snapshot().changes[0].state, 'ignored')
})
test('explicit auto-publish for trusted compatibility records, retain last good list when parser breaks', async (t) => {
  let source = gbaList(newGame)
  const m = testStore(t, { manifest: async () => source })
  m.configure({ hours: 6, versions: true, games: true })
  const a = await m.run('gbads').finished
  assert.equal(a[0].published, 1)
  const initial = m.catalog.overview.total
  source = '# unrelated content'
  const b = await m.run('gbads').finished
  assert.match(b[0].error, /兼容表/)
  assert.equal(m.catalog.overview.total, initial)
  assert.equal(m.snapshot().sources.find((s) => s.id === 'gbads').count, 150)
})
test('new stable releases update the catalog atomically and preview releases stay in review', async (t) => {
  const v = release('port-silk', 'v2.6.0'),
    pre = release('port-silk', 'v2.7.0-rc', true, '2027-01-06T13:00:00Z')
  let fails = false
  const m = testStore(t, {
    releases: async () => {
      if (fails) throw Error('network off')
      return [pre, v]
    },
  })
  await m.run('port-silk').finished
  const game = () => m.catalog.games.get('silk')
  assert.equal(game().options[0].version, 'v2.6.0')
  assert.equal(m.catalog.overview.features[0].link, v.url)
  assert.equal(m.snapshot().changes.find((c) => c.pre).state, 'pending')
  await m.run('port-silk').finished
  assert.equal(m.snapshot().changes.length, 2)
  assert.equal(m.history(game(), 0, history).items.length, 2)
  fails = true
  const info = await m.run('port-silk').finished
  assert.match(info[0].error, /network off/)
  assert.equal(m.history(game(), 0, history).items[1].tag, 'v2.6.0')
  m.decision(m.snapshot().changes.find((c) => c.state === 'published').id, 'undo')
  assert.equal(game().options[0].version, 'v2.5.0')
})
test('separate branch histories even if two plugins support the same game', async (t) => {
  const m = testStore(t, {
    releases: async () =>
      ['tears-of-the-kingdom-1.0.1', 'tears-of-the-kingdom-purah-pad-1.0.0-sickops.3', 'hades-1.0.0'].map(
        (v) => release('eden-list', v),
      ),
    manifest: async () => {
      throw Error('offline')
    },
  })
  await m.run('eden-list').finished
  const g = m.catalog.games.get('totk')
  assert.deepEqual(
    m.history(g, 0, history).items.map((v) => v.tag),
    ['tears-of-the-kingdom-1.0.1'],
  )
  assert.deepEqual(
    m.history(g, 1, history).items.map((v) => v.tag),
    ['tears-of-the-kingdom-purah-pad-1.0.0-sickops.3'],
  )
})
test('metadata editors remain independent from imported releases', async (t) => {
  const m = testStore(t, { releases: async () => [release('port-silk', 'v3.0.0')] })
  m.edit({ id: 'silk', title: '测试显示名', aliases: '别名测试', hidden: true })
  assert.ok(!m.catalog.games.has('silk'))
  assert.ok(m.catalog.overview.features.every((g) => g.id !== 'silk'))
  await m.run('port-silk').finished
  m.edit({ id: 'silk', title: '测试显示名', aliases: '别名测试', hidden: false })
  const items = m.catalog.library(new URLSearchParams('q=别名测试'), new Set()).items
  assert.equal(items[0].title, '测试显示名')
  assert.equal(m.catalog.games.get('silk').options[0].version, 'v3.0.0')
})
test('scheduler checks due sources only, skips paused sources and excludes overlapping jobs', async (t) => {
  let n = 0,
    now = Date.now()
  const m = testStore(
    t,
    {
      releases: async () => {
        n++
        return []
      },
    },
    { clock: () => now },
  )
  for (const src of sources) if (src.id !== 'port-silk') m.source(src.id, false)
  const job = m.tick()
  assert.throws(() => m.run(), /已有/)
  await job.finished
  assert.equal(n, 1)
  assert.equal(m.tick(), undefined)
  now += 7 * 3600000
  await m.tick().finished
  assert.equal(n, 2)
  m.configure({ hours: 0, games: false, versions: false })
  now += 10 * 3600000
  assert.equal(m.tick(), undefined)
})
test('reject external manifest links and remove active markup from upstream descriptions', () => {
  const v = releaseRecord('a/b', {
    tag_name: 'v1.2.0-test',
    published_at: '2027-01-01T11:00:00Z',
    body: '<img src=x>Fixed [menu](https://example.org)',
    name: 'title',
  })
  assert.equal(v.note, 'Fixed menu')
  assert.equal(v.pre, true)
  assert.throws(
    () =>
      parseManifest(
        byId.get('gba-list'),
        JSON.stringify({
          companions: [
            { games: [{ title: 'Test Game' }], version: '1.0', url: 'https://outside.invalid', id: 'hack' },
          ],
        }),
      ),
    /GitHub/,
  )
})
test('conditional requests reuse cached content and rate limits are explicit', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  let calls = 0
  const c = githubClient(db, {
    token: '',
    fetcher: async (url, opts) => {
      calls++
      if (calls === 1)
        return new Response(JSON.stringify([{ tag_name: '1.0', published_at: '2027-01-03T00:00:00Z' }]), {
          headers: { ETag: 'abc' },
        })
      if (calls === 2) {
        assert.equal(opts.headers['If-None-Match'], 'abc')
        return new Response(null, { status: 304 })
      }
      return new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0' } })
    },
  })
  const src = byId.get('port-silk')
  await c.releases(src)
  assert.equal((await c.releases(src))[0].tag, '1.0')
  await assert.rejects(c.releases(src), /频率受限/)
  assert.equal((await c.releases(src, { cached: true }))[0].tag, '1.0')
})
test('admin endpoints are local, credential-aware and block cross-origin mutation', async (t) => {
  const server = init({ dbFile: ':memory:', adminKey: 'only-in-test' })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const root = 'http://127.0.0.1:' + server.address().port
  const headers = { 'X-DuoPlay-Admin': '1' }
  assert.equal((await fetch(root + '/api/admin')).status, 403)
  assert.equal((await fetch(root + '/api/admin', { headers })).status, 401)
  headers.Authorization = 'Bearer only-in-test'
  assert.equal((await fetch(root + '/api/admin', { headers })).status, 200)
  const body = JSON.stringify({ hours: 3, games: false, versions: true })
  assert.equal(
    (
      await fetch(root + '/api/admin/settings', {
        method: 'POST',
        headers: { ...headers, Origin: 'https://example.com' },
        body,
      })
    ).status,
    403,
  )
  assert.equal((await fetch(root + '/api/admin/settings', { method: 'POST', headers, body })).status, 200)
  const state = await (await fetch(root + '/api/admin', { headers })).json()
  assert.equal(state.settings.hours, 3)
})
