import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { monitor } from './monitor.mjs'
import { rateRepo, rateVideo, parseFeed, searchClient, defaults } from './discovery-search.mjs'

const start = Date.parse('2026-12-28T10:00:00Z')
function repo(id = 97, full_name = 'new-artist/skyline-ds') {
  return {
    id,
    full_name,
    description: 'Skyline game, a native dual-screen Android port for AYN Thor with map and inventory',
    created_at: '2026-12-18T10:00:00Z',
    pushed_at: '2026-12-25T15:00:00Z',
    topics: ['android'],
    fork: false,
  }
}
function entry(name, tag = 'v1.0.0', date = '2026-12-24T10:00:00Z') {
  return {
    tag,
    title: tag,
    url: 'https://github.com/' + name + '/releases/tag/' + tag,
    note: 'Map on lower panel',
    at: date,
    assets: [],
    pre: false,
    feed: true,
  }
}
const video = {
  bv: 'BV1z9YpEXYae',
  time: '2026-12-24T10:00:00Z',
  title: '《星海测试》安卓版双屏移植发布',
  author: '另一位新作者',
  mid: '910234567899',
  cover: '',
  seconds: 120,
}
const cfg = { ...defaults, githubWords: ['dual-screen', '安卓移植'], biliWords: ['双屏移植', '下屏助手'] }
const fakeSearch = (items) => async () => ({ items, total: items.length })
const newItem = {
  gameId: '',
  title: '星海测试',
  platform: 'PC',
  name: 'Skyline Duo',
  feature: '触控地图',
  note: '测试',
}
function fixture(
  t,
  { repos = [repo()], feed = async (n) => [entry(n)], posts = [video], clock = () => start, search } = {},
) {
  const m = monitor(':memory:', {
    clock,
    discoveryClient: { search: search || fakeSearch(repos), feed },
    videoClient: { search: async () => posts, video: async (bv) => posts.find((v) => v.bv === bv) },
  })
  t.after(() => m.close())
  m.finder.configure(cfg)
  return m
}
test('discovery is independent of known accounts and stores only current public candidates', async (t) => {
  const old = { ...repo(103, 'old/repo'), created_at: '2021-01-01T00:00:00Z' }
  const m = fixture(t, {
    repos: [
      repo(),
      repo(),
      repo(98, 'kyannon/gba-ds'),
      { ...repo(99), private: true },
      { ...repo(101), archived: true },
      old,
    ],
    posts: [video, { ...video, bv: 'BV1TTpPPZaQ3', time: '2024-08-01T01:00:00Z' }],
    feed: async (n) => [entry(n, 'v1', n === 'old/repo' ? '2024-03-01T01:00:00Z' : video.time)],
  })
  const before = m.catalog.games.size
  const result = await m.finder.run().finished
  assert.deepEqual(result.errors, [])
  assert.deepEqual([result.github.added, result.bilibili.added], [1, 1])
  assert.equal(m.finder.snapshot().items.length, 2)
  assert.equal(m.catalog.games.size, before)
  assert.equal(
    m.bili.publicPosts().some((v) => v.bv === video.bv),
    false,
  )
  const b = m.finder.snapshot().items.find((c) => c.bv)
  assert(b.reasons.includes('库外 UP 主'))
  await m.finder.run().finished
  assert.equal(m.finder.snapshot().items.length, 2)
  m.finder.review({ key: b.key, action: 'ignore' })
  assert.equal(m.bili.snapshot().items.find((x) => x.bv === b.bv).state, 'ignored')
  await m.finder.run().finished
  assert.equal(m.finder.snapshot().items.filter((x) => x.state === 'ignored').length, 1)
})
test('web and video candidates merge under one work, keep separate history, and can be withdrawn', async (t) => {
  const m = fixture(t)
  const original = m.catalog.games.size
  await m.finder.run().finished
  m.finder.review({ ...newItem, key: 'gh:97', action: 'publish' })
  assert.equal(m.catalog.games.size, original + 1)
  const gid = m.finder.snapshot().items.find((x) => x.key === 'gh:97').game
  assert.equal(m.history(m.catalog.games.get(gid), 0, new URLSearchParams()).items[0].tag, 'v1.0.0')
  m.finder.review({ ...newItem, key: 'bv:' + video.bv, action: 'publish', gameId: gid })
  const g = m.catalog.games.get(gid)
  assert.equal(g.count, 2)
  assert.equal(g.options[1].target, 'https://www.bilibili.com/video/' + video.bv + '/')
  assert.equal(m.history(g, 1, new URLSearchParams()).items[0].bv, video.bv)
  assert.throws(() => m.finder.review({ key: 'gh:97', action: 'ignore' }))
  m.finder.review({ key: 'bv:' + video.bv, action: 'reopen' })
  assert.equal(m.catalog.games.get(gid).count, 1)
  m.finder.review({ key: 'gh:97', action: 'reopen' })
  assert.equal(m.catalog.games.size, original)
  assert(!m.snapshot().sources.some((x) => x.id === 'found-97'))
})
test('approved GitHub repositories survive restart and receive subsequent updates', async (t) => {
  const d = mkdtempSync(join(tmpdir(), 'duoplay-scout-'))
  const file = join(d, 'db.sqlite')
  let tag = 'v1.0.0'
  const releases = async (s) => [entry(s.repo, tag, tag === 'v1.0.0' ? video.time : '2026-12-27T00:00:00Z')]
  const opts = {
    clock: () => start,
    videoClient: { search: async () => [] },
    discoveryClient: { search: fakeSearch([repo()]), feed: (n) => releases({ repo: n }) },
    client: { releases },
  }
  let m = monitor(file, opts)
  t.after(() => {
    m.close()
    rmSync(d, { recursive: true, force: true })
  })
  m.finder.configure(cfg)
  const n = m.snapshot().sources.length
  await m.finder.run().finished
  m.finder.review({ ...newItem, key: 'gh:97', action: 'publish', gameId: 'stardew' })
  m.close()
  m = monitor(file, opts)
  assert.equal(m.snapshot().sources.length, n + 1)
  tag = 'v1.1.0'
  await m.run('found-97').finished
  const game = m.catalog.games.get('stardew')
  const ix = game.options.findIndex((o) => o.channel === 'found-97')
  assert.equal(game.options[ix].version, tag)
  assert.equal(game.options[ix].author, 'new-artist')
  assert.equal(m.history(game, ix, new URLSearchParams()).items.length, 2)
  m.source('found-97', false)
  assert.equal(m.snapshot().sources.find((s) => s.id === 'found-97').enabled, false)
})
test('a new repository without a release becomes a verified feed entry at the next push', async (t) => {
  let fresh = repo()
  let records = []
  const m = fixture(t, {
    posts: [],
    search: async () => ({ items: [fresh], total: 1 }),
    feed: async () => records,
  })
  await m.finder.run().finished
  assert.equal(m.finder.snapshot().items[0].tag, undefined)
  fresh = { ...fresh, pushed_at: '2026-12-27T11:00:00Z' }
  records = [entry(fresh.full_name)]
  await m.finder.run().finished
  assert.equal(m.finder.snapshot().items[0].tag, 'v1.0.0')
  assert.equal(m.finder.snapshot().items.length, 1)
})
test('temporary search failure leaves the other platform operational, with bounded scheduled runs', async (t) => {
  let clock = start
  const m = fixture(t, {
    clock: () => clock,
    search: async () => {
      throw Error('GitHub HTTP 429')
    },
  })
  const running = m.finder.tick()
  assert.throws(() => m.finder.run(), /运行/)
  const result = await running.finished
  assert.equal(result.errors.length, 1)
  assert.equal(result.bilibili.added, 1)
  assert(!m.finder.tick())
  clock += 7 * 3600000
  m.finder.configure({ ...cfg, github: false })
  assert.equal((await m.finder.tick().finished).github.queries, 0)
  m.finder.configure({ ...cfg, enabled: false })
  clock += 13 * 3600000
  assert(!m.finder.tick())
  assert.throws(() => m.finder.configure({ ...cfg, days: -1 }))
})
test('avoid incidental devices, tools and arbitrary links; only GitHub search receives authentication', async () => {
  assert(!rateRepo({ ...repo(), description: 'Linux only dual screen app for AYN Thor' }))
  assert(!rateRepo({ ...repo(), description: 'Dual-screen wallpaper launcher for AYN Thor' }))
  assert(!rateVideo('双屏手机开箱，游戏体验'))
  assert(!rateVideo('双屏掌机启动器工具箱发布'))
  assert(rateVideo('个人移植版《新作品》双屏版发布'))
  assert.equal(
    parseFeed(
      'foo/bar',
      '<feed><entry><updated>2026-12-12T00:00:00Z</updated><link href="https://elsewhere.example/download"/></entry></feed>',
    ).length,
    0,
  )
  const feed =
    '<feed><entry><updated>2026-12-12T00:00:00Z</updated><link href="https://github.com/foo/bar/releases/tag/v0.2-beta"/><title>v0.2-beta</title><content type="html">&lt;p&gt;Release note&lt;/p&gt;</content></entry></feed>'
  const client = searchClient({
    token: 'test-only',
    fetcher: async (url, opts) => {
      if (url.startsWith('https://api.github.com/search/repositories?')) {
        const q = new URL(url).searchParams.get('q')
        assert(q.includes('is:public') && q.includes('pushed:>=2026-12-10'))
        assert.equal(opts.headers.Authorization, 'Bearer test-only')
        return Response.json({ items: [], total_count: 0 })
      }
      assert(!opts.headers.Authorization)
      assert.equal(url, 'https://github.com/foo/bar/releases.atom')
      return new Response(feed)
    },
  })
  await client.search('dual-screen', '2026-12-10')
  const records = await client.feed('foo/bar')
  assert(records[0].pre)
  assert.equal(records[0].note, 'Release note')
  await assert.rejects(client.feed('foo/../../bad'))
})
