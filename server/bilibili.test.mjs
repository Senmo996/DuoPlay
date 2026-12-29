import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { community, proposeVideo, relevant } from './community.mjs'
import { parseBvid, parsePage, safeCover, candidates } from './bilibili.mjs'
import { createCatalog } from './catalog.mjs'
import { init } from './index.mjs'

const bv = 'BV1QGUJz1EnZ',
  second = 'BV1tM2HzgEWE'
const row = {
  bv,
  author: 'UP A',
  mid: '42',
  time: '2026-12-19T07:10:00Z',
  title: '星露谷中文下屏助手 V1.1.1',
  cover: 'https://i0.hdslb.com/bfs/archive/test.jpg',
  seconds: 60,
}
function isolated(t, opts) {
  const db = new DatabaseSync(':memory:')
  const catalog = createCatalog()
  const feed = community(db, () => catalog, { seed: [], ...opts })
  t.after(() => {
    feed.close()
    db.close()
  })
  return feed
}
test('only canonical videos are accepted; AV paths and arbitrary hosts never reach fetch', () => {
  assert.equal(parseBvid(bv), bv)
  assert.equal(parseBvid('https://www.bilibili.com/video/' + bv + '/?p=1'), bv)
  assert.throws(() => parseBvid('https://www.bilibili.com.other.invalid/video/' + bv))
  assert.throws(() => parseBvid('https://example.com/' + bv))
  assert.equal(safeCover('https://example.com/bfs/archive/index.jpg'), '')
  assert.equal(safeCover('http://i2.hdslb.com/bfs/archive/a.jpg'), 'https://i2.hdslb.com/bfs/archive/a.jpg')
})
test('extract public card metadata without evaluating remote scripts', () => {
  const card =
    '<div class="bili-video-card"><a href="//www.bilibili.com/video/' +
    bv +
    '/"><h3 title="GBA DS &amp; 双屏"></h3></a><a href="//space.bilibili.com/42"><span class="bili-video-card__info--author">UP A</span></a></div>'
  const items = candidates(card + card)
  assert.deepEqual(items, [{ bv, title: 'GBA DS & 双屏', mid: '42', author: 'UP A' }])
  const embedded = {
    videoData: {
      bvid: bv,
      title: row.title,
      pubdate: 1784571000,
      owner: { name: 'UP A', mid: 42 },
      pic: row.cover,
      duration: 60,
      desc: 'private text should not be copied',
    },
  }
  const page = 'window.__INITIAL_STATE__=' + JSON.stringify(embedded) + ';(function(){throw Error()})()'
  const v = parsePage(page, bv)
  assert.equal(v.bv, bv)
  assert.equal(v.mid, '42')
  assert.equal(v.desc, undefined)
  assert.throws(() => parsePage(page, second))
  assert.throws(() => candidates('<html>verification</html>'))
  assert.equal(relevant('双屏笔记本显示器'), false)
  assert.equal(relevant(row.title), true)
  assert.deepEqual(proposeVideo(row).games, ['stardew'])
  assert.equal(proposeVideo(row).version, '1.1.1')
  assert.deepEqual(proposeVideo({ ...row, title: 'Eden Duo 双屏版旷野之息' }).projects, ['eden'])
})
test('deduplicate across queries; submission needs review; publishing and withdrawing preserve the official download', async (t) => {
  let calls = 0
  const feed = isolated(t, {
    client: {
      search: async () => [row, row],
      video: async () => {
        calls++
        return row
      },
    },
  })
  feed.configure({ enabled: true, keywords: ['GBA DS', '双屏版'], following: [] })
  const job = feed.run()
  assert.throws(() => feed.run(), /运行/)
  assert.equal((await job.finished).added, 1)
  assert.equal(calls, 1)
  assert.equal(feed.publicPosts().length, 0)
  const entry = feed.snapshot().items[0]
  assert.equal((await feed.submit(bv)).exists, true)
  feed.save({ ...entry, state: 'published', target: 'https://example.org' })
  assert.equal(feed.publicPosts().length, 1)
  assert.equal(feed.publicPosts()[0].target, undefined)
  assert.throws(() => feed.save({ ...entry, state: 'published', games: ['invented-id'] }))
  feed.save({ ...entry, state: 'ignored' })
  assert.equal((await feed.run().finished).added, 0)
  assert.equal(feed.publicPosts().length, 0)
  assert.equal(calls, 1)
})
test('watch lists check UID, obey the schedule and preserve existing posts during failures', async (t) => {
  let now = Date.now(),
    fail = false
  const feed = isolated(t, {
    clock: () => now,
    seed: [proposeVideo(row)],
    client: {
      search: async () => {
        if (fail) throw Error('HTTP 412')
        return [{ ...row, mid: '88', bv: second }]
      },
      video: async () => {
        throw Error('wrong user')
      },
    },
  })
  feed.configure({ enabled: true, keywords: [], following: ['42'] })
  const s = await feed.tick().finished
  assert.equal(s.checked, 0)
  assert.equal(feed.tick(), undefined)
  now += 7 * 3600000
  fail = true
  const err = await feed.tick().finished
  assert.equal(err.errors.length, 1)
  assert.equal(feed.publicPosts()[0].bv, bv)
  feed.configure({ enabled: false, keywords: [], following: ['42'] })
  now += 24 * 3600000
  assert.equal(feed.tick(), undefined)
})
test('frontend sees published BVs with game and project links; admin changes isolated in SQLite', async (t) => {
  const server = init({ dbFile: ':memory:', adminKey: '' })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const root = 'http://127.0.0.1:' + server.address().port + '/api/'
  const get = async (path) => (await fetch(root + path)).json()
  const headers = { 'X-DuoPlay-Admin': '1', 'Content-Type': 'application/json' }
  const detail = await get('games/stardew')
  assert.ok(detail.videos.length >= 3)
  assert.equal(detail.options.length, 5)
  assert.equal(detail.options.filter((x) => new URL(x.target).hostname === 'github.com').length, 3)
  assert.equal(detail.options.filter((x) => new URL(x.target).hostname === 'www.bilibili.com').length, 2)
  const v = detail.videos[0]
  const first = await get('videos?game=stardew')
  assert.equal(first.total, detail.videos.length)
  assert.ok((await get('videos?project=eden')).total > 1)
  const body = JSON.stringify({ ...v, state: 'pending' })
  assert.equal((await fetch(root + 'admin/bili/save', { method: 'POST', body })).status, 403)
  assert.equal((await fetch(root + 'admin/bili/save', { method: 'POST', body, headers })).status, 200)
  assert.equal((await get('videos?game=stardew')).total, first.total - 1)
  assert.equal((await get('games/stardew')).videos.length, first.total - 1)
  assert.equal(
    (
      await fetch(root + 'admin/bili/submit', {
        method: 'POST',
        headers,
        body: JSON.stringify({ bv: 'http://untrusted.example' }),
      })
    ).status,
    400,
  )
})
