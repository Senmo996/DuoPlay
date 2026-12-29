import {
  defaults,
  rateRepo,
  rateVideo,
  repoOf,
  suggestedGame,
  proposedTitle,
  videoInfo,
  searchClient,
} from './discovery-search.mjs'
import { biliClient, publicError } from './bilibili.mjs'
import { generatedId, titleKey, repoURL, matchesTitle, canonical } from './editions.mjs'

const DAY = 86400000
const clean = (s) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
const catKey = (s) => s.toLowerCase().replace(/[\s._-]/g, '')
const parse = (row) => JSON.parse(row.data)
const unique = (a) => [...new Set(a)]
const fields = ['github', 'bilibili']
export function discovery(db, options) {
  const {
    catalog,
    bili,
    knownSources,
    rebuild,
    clock = Date.now,
    hours,
    ghClient = searchClient(),
    videoClient = biliClient(),
  } = options
  db.exec(`
  CREATE TABLE IF NOT EXISTS discover_state(name TEXT PRIMARY KEY,data TEXT);
  CREATE TABLE IF NOT EXISTS discover_items(id TEXT PRIMARY KEY, provider TEXT, state TEXT NOT NULL, data TEXT, binding TEXT, seen INTEGER);
  CREATE TABLE IF NOT EXISTS discover_checks(id TEXT PRIMARY KEY, stamp INTEGER, pushed TEXT);
  CREATE TABLE IF NOT EXISTS discover_feeds(id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS discover_runs(id INTEGER PRIMARY KEY, data TEXT);
 `)
  const get = (k, d) =>
    JSON.parse(db.prepare('SELECT data FROM discover_state WHERE name=?').get(k)?.data || 'null') ?? d
  const set = (k, v) =>
    db.prepare('INSERT OR REPLACE INTO discover_state VALUES(?,?)').run(k, JSON.stringify(v))
  const read = (id) => db.prepare('SELECT * FROM discover_items WHERE id=?').get(id)
  const settings = () => get('settings', defaults)
  const insert = db.prepare("INSERT OR IGNORE INTO discover_items VALUES(?,?,'pending',?,null,?)")
  const published = () =>
    db
      .prepare(
        "SELECT binding FROM discover_items WHERE provider='github' AND state='published' ORDER BY seen,id",
      )
      .all()
      .map((x) => JSON.parse(x.binding))
  const known = () => {
    const set = new Set(knownSources.map((s) => s.repo.toLowerCase()))
    for (const g of catalog().games.values())
      for (const o of g.options) {
        for (const url of [o.source, o.target, o.host]) {
          const repo = repoOf(url)
          if (repo) set.add(repo)
        }
      }
    for (const x of db
      .prepare("SELECT data FROM discover_items WHERE provider='github' AND state!='pending'")
      .all()
      .map(parse))
      set.add(x.repo.toLowerCase())
    return set
  }
  const count = (c, p) => {
    c[p] = (c[p] || 0) + 1
  }
  const queue = (words, n, key) => {
    if (!words.length) return []
    const step = Math.min(n, words.length),
      base = get(key, 0) % words.length
    set(key, (base + step) % words.length)
    return Array.from({ length: step }, (_, i) => words[(base + i) % words.length])
  }
  let current = null,
    closed = false
  const nextAt = () =>
    settings().enabled && hours() ? new Date(get('last', 0) + hours() * 3600000).toISOString() : null
  const configure = (v) => {
    if (
      ![7, 14, 30, 60, 90].includes(v.days) ||
      !['enabled', ...fields].every((k) => typeof v[k] === 'boolean')
    )
      throw publicError('检查发现设置')
    const config = { enabled: v.enabled, github: v.github, bilibili: v.bilibili, days: v.days }
    for (const p of fields) {
      const field = p === 'github' ? 'githubWords' : 'biliWords'
      const words = v[field]
      if (
        !Array.isArray(words) ||
        words.length > 40 ||
        words.some((x) => typeof x !== 'string' || !clean(x) || x.length > 75 || /[<>:\r\n]/.test(x))
      )
        throw publicError('每个来源最多 40 个关键词，每行最多 75 个字符，不使用查询限定符。')
      config[field] = unique(words.map(clean))
      if (v[p] && !words.length) throw publicError('启用的来源至少需要一个关键词')
    }
    if (v.enabled && !v.github && !v.bilibili) throw publicError('请至少选择一个搜索平台')
    set('settings', config)
  }
  function add(item, counts) {
    const suggested = suggestedGame(item, catalog().manageGames || [...catalog().games.values()])
    const existing = read(item.key)
    if (existing && existing.state === 'pending' && item.provider === 'github') {
      const prior = parse(existing)
      if ((!prior.tag || item.tag) && item.at >= prior.at) {
        db.prepare('UPDATE discover_items SET data=? WHERE id=?').run(
          JSON.stringify({ ...item, suggested }),
          item.key,
        )
        if (!prior.tag && item.tag) count(counts, 'upgraded')
      }
      return 0
    }
    const fresh = insert.run(item.key, item.provider, JSON.stringify({ ...item, suggested }), clock()).changes
    if (fresh) count(counts, 'added')
    return fresh
  }
  function snapshot() {
    const posts = new Map(bili.snapshot().items.map((x) => [x.bv, x]))
    const items = db
      .prepare('SELECT * FROM discover_items ORDER BY seen DESC')
      .all()
      .map((row) => {
        const item = parse(row)
        const post = posts.get(item.bv)
        const binding = row.binding ? JSON.parse(row.binding) : null
        const state = post?.state || row.state
        const reasons = item.reasons.slice()
        if (
          item.tag &&
          item.created &&
          Date.parse(item.created) >= clock() - settings().days * DAY &&
          !reasons.includes('近期新仓')
        )
          reasons.push('近期新仓')
        return {
          ...item,
          reasons,
          proposal: proposedTitle(item),
          state,
          seen: row.seen,
          suggested: suggestedGame(item, catalog().manageGames),
          game: canonical(binding?.gameId || post?.games?.[0] || ''),
          display: binding?.work?.title || post?.topic || '',
          videoOnly: !!post && !post.adapter,
        }
      })
      .sort((a, b) => Number(!!b.tag) - Number(!!a.tag) || b.at.localeCompare(a.at) || b.score - a.score)
    const siblings = new Map()
    for (const x of items) {
      const title = x.suggested || titleKey(x.proposal)
      if (title && x.state === 'pending') siblings.set(title, (siblings.get(title) || 0) + 1)
    }
    for (const x of items)
      if (x.state === 'pending') x.related = (siblings.get(x.suggested || titleKey(x.proposal)) || 1) - 1
    return {
      settings: settings(),
      nextAt: nextAt(),
      current,
      items,
      runs: db.prepare('SELECT data FROM discover_runs ORDER BY id DESC LIMIT 10').all().map(parse),
    }
  }
  async function onGitHub(since, words, run) {
    const counts = run.github,
      knownRepos = known(),
      rows = new Map()
    const existingRepos = new Map(
      db
        .prepare("SELECT * FROM discover_items WHERE provider='github'")
        .all()
        .map((x) => [x.id, x]),
    )
    for (const word of words) {
      if (closed) return
      current.label = 'GitHub · ' + word
      try {
        const stateKey = 'page:gh:' + word
        const page = get(stateKey, 1)
        const result = await ghClient.search(word, since.slice(0, 10), page)
        set(
          stateKey,
          page === 1 && result.total > 100
            ? Math.min(
                10,
                2 + (get('depth:' + word, 0) % Math.max(1, Math.min(9, Math.ceil(result.total / 100) - 1))),
              )
            : 1,
        )
        if (page > 1) set('depth:' + word, get('depth:' + word, 0) + 1)
        if (result.partial) run.errors.push('GitHub · ' + word + ' 的结果不完整')
        for (const raw of result.items) {
          const candidate = rateRepo(raw)
          if (!candidate || knownRepos.has(candidate.repo.toLowerCase()) || rows.has(candidate.key)) continue
          const existing = existingRepos.get(candidate.key)
          if (existing) {
            const prev = parse(existing)
            if (
              existing.state !== 'pending' ||
              (prev.pushed === candidate.pushed && (prev.tag || clock() - existing.seen < 6 * 3600000))
            )
              continue
            candidate.recheck = true
          }
          if (!Number.isFinite(Date.parse(candidate.pushed)) || candidate.pushed < since) continue
          const last = db.prepare('SELECT stamp,pushed FROM discover_checks WHERE id=?').get(candidate.key)
          if (last && last.pushed === candidate.pushed && clock() - last.stamp < DAY) continue
          rows.set(candidate.key, { ...candidate, word })
        }
        counts.scanned += result.items.length
      } catch (e) {
        run.errors.push('GitHub · ' + word + ' · ' + e.message)
        if (/频率|额度|403|429/.test(e.message)) break
      }
      counts.queries++
    }
    // Prioritize recent pushes and new originals, but let independent forks with releases through.
    const rank = (v) =>
      (v.recheck ? 2 : 0) +
      v.score +
      Math.max(0, 8 - (clock() - Date.parse(v.pushed)) / DAY) +
      (v.created >= since ? 2 : 0)
    const ordered = [...rows.values()].sort((a, b) => rank(b) - rank(a))
    const fingerprints = new Set()
    for (const item of ordered) {
      if (closed || counts.checked >= 22) return
      const fp = catKey(item.title) + ':' + catKey(item.description)
      if (item.fork && fingerprints.has(fp)) continue
      current.label = '核对发布页 · ' + item.repo
      counts.checked++
      try {
        const feed = await ghClient.feed(item.repo)
        if (closed) return
        const entry = feed.find((v) => v.at >= since && Date.parse(v.at) <= clock() + 300000)
        if (
          !entry &&
          (item.fork || item.score < 8 || item.created < since || !Number.isFinite(Date.parse(item.created)))
        ) {
          db.prepare('INSERT OR REPLACE INTO discover_checks VALUES(?,?,?)').run(
            item.key,
            clock(),
            item.pushed,
          )
          continue
        }
        if (entry) {
          item.at = entry.at
          item.tag = entry.tag
          item.preview = entry.pre
          item.release = entry.url
          item.note = entry.note.slice(0, 440)
          item.reasons.unshift(entry.pre ? '预发布线索' : '有发布记录')
          item.reasons.push(item.created < since ? '已有仓库' : '近期新仓')
        } else {
          item.at = item.created
          item.reasons.unshift('仅新建仓库')
        }
        if (knownRepos.has(item.repo.toLowerCase())) continue
        const added = add(item, counts)
        if (entry)
          db.prepare('INSERT OR REPLACE INTO discover_feeds VALUES(?,?)').run(item.key, JSON.stringify(feed))
        if (added) {
          if (entry) count(counts, 'confirmed')
          fingerprints.add(fp)
          knownRepos.add(item.repo.toLowerCase())
        }
      } catch (e) {
        run.errors.push(item.repo + ' · ' + e.message)
        if (/403|429/.test(e.message)) return
      }
    }
  }
  async function onBili(since, words, run) {
    const counts = run.bilibili,
      found = new Map()
    const posts = bili.snapshot().items
    const knownIds = new Set(posts.map((v) => v.bv)),
      authors = new Set(posts.filter((v) => v.state === 'published').map((v) => v.mid))
    // Restore the cross-list entry after an interrupted check without duplicating the Bilibili post.
    for (const v of posts.filter(
      (v) =>
        v.state === 'pending' &&
        /^(全站发现|关键词)/.test(v.source) &&
        v.time >= since &&
        !read('bv:' + v.bv),
    )) {
      const recovered = videoInfo(v, v.source.split(' · ').at(-1), !authors.has(v.mid))
      if (recovered && add(recovered, counts)) {
        count(counts, 'confirmed')
        if (!authors.has(v.mid)) count(counts, 'newAuthors')
      }
    }
    for (const word of words) {
      if (closed) return
      current.label = 'B 站 · ' + word
      try {
        const list = await videoClient.search(word)
        counts.scanned += list.length
        for (const v of list) {
          const fit = rateVideo(v.title)
          if (!fit || knownIds.has(v.bv) || read('bv:' + v.bv)) continue
          const last = db.prepare('SELECT stamp FROM discover_checks WHERE id=?').get('bv:' + v.bv)
          if (last && clock() - last.stamp < 7 * DAY) continue
          found.set(v.bv, { ...v, word, score: fit.score + (authors.has(v.mid) ? 0 : 2) })
        }
      } catch (e) {
        run.errors.push('B 站 · ' + word + ' · ' + e.message)
        if (/403|412|429/.test(e.message)) return
      }
      counts.queries++
    }
    for (const candidate of [...found.values()].sort((a, b) => b.score - a.score).slice(0, 14)) {
      if (closed) return
      current.label = '核对投稿 · ' + candidate.bv
      counts.checked++
      try {
        const meta = await videoClient.video(candidate.bv)
        if (closed) return
        if (meta.bv !== candidate.bv || meta.mid !== candidate.mid) continue
        const item = videoInfo(meta, candidate.word, !authors.has(meta.mid))
        if (!item || meta.time < since || Date.parse(meta.time) > clock() + 300000) {
          db.prepare('INSERT OR REPLACE INTO discover_checks VALUES(?,?,?)').run(
            'bv:' + candidate.bv,
            clock(),
            '',
          )
          continue
        }
        if (bili.discover(meta, candidate.word) && add(item, counts)) {
          count(counts, 'confirmed')
          if (!authors.has(meta.mid)) count(counts, 'newAuthors')
        }
      } catch (e) {
        run.errors.push(candidate.bv + ' · ' + e.message)
        if (/403|412|429/.test(e.message)) return
      }
    }
  }
  function run(trigger = '手动搜索') {
    if (current || bili.snapshot().running) throw publicError('已有发现或 B 站采集正在运行，请稍后重试', 409)
    const cfg = settings()
    const githubWords = cfg.github ? queue(cfg.githubWords, 6, 'gh-pos') : []
    const biliWords = cfg.bilibili ? queue(cfg.biliWords, 6, 'bv-pos') : []
    if (!githubWords.length && !biliWords.length) throw publicError('请先启用一个发现来源')
    const since = new Date(clock() - cfg.days * DAY).toISOString()
    const counts = () => ({ scanned: 0, queries: 0, checked: 0, added: 0, confirmed: 0 })
    const job = {
      trigger,
      started: clock(),
      days: cfg.days,
      githubWords,
      biliWords,
      github: counts(),
      bilibili: counts(),
      errors: [],
    }
    current = { job, label: '准备搜索' }
    const finished = (async () => {
      try {
        for (const [fn, terms] of [
          [onGitHub, githubWords],
          [onBili, biliWords],
        ]) {
          if (!terms.length || closed) continue
          try {
            await fn(since, terms, job)
          } catch (e) {
            job.errors.push(e.message)
          }
        }
      } finally {
        if (!closed) {
          job.finished = clock()
          db.prepare('INSERT INTO discover_runs(data) VALUES(?)').run(JSON.stringify(job))
          db.exec(
            'DELETE FROM discover_runs WHERE id NOT IN (SELECT id FROM discover_runs ORDER BY id DESC LIMIT 60)',
          )
          set('last', clock())
        }
        current = null
      }
      return job
    })()
    finished.catch((e) => console.error('Discovery', e.message))
    return { finished }
  }
  function tick() {
    if (!current && !closed && !bili.snapshot().running && nextAt() && Date.parse(nextAt()) <= clock())
      return run('定时搜索')
  }
  return {
    published,
    configure,
    snapshot,
    tick,
    run,
    get running() {
      return !!current
    },
    close() {
      closed = true
    },
    review,
  }
  function review(input) {
    const { key, action } = input
    if (!['publish', 'ignore', 'reopen'].includes(action)) throw publicError('不支持该操作')
    if (typeof key !== 'string') throw publicError('候选编号不正确')
    const row = read(key)
    if (!row) throw publicError('候选不存在', 404)
    const item = parse(row)
    const old = item.bv ? bili.snapshot().items.find((v) => v.bv === item.bv) : null
    const status = old?.state || row.state
    const target = { publish: 'published', ignore: 'ignored', reopen: 'pending' }[action]
    if (!target || (status === 'pending') === (action === 'reopen'))
      throw publicError('状态已改变，请刷新', 409)
    const bind = action === 'publish' ? validateBinding(input, item, catalog().manageGames) : null
    if (item.bv) {
      if (!old) throw publicError('请先核对原视频', 404)
      const draft = bind
        ? {
            adapter: {
              name: bind.name,
              github: repoURL(input.github || ''),
              system: bind.platform,
              note: bind.note,
            },
            topic: bind.name,
            category: input.category === '汉化适配' ? '汉化适配' : '发布更新',
            summary: bind.feature,
            version: clean(input.version).slice(0, 35),
            games: bind.linked ? [bind.gameId] : [],
            newGames: bind.linked ? [] : [{ title: bind.work.title, system: bind.platform }],
          }
        : {}
      bili.save({ ...old, ...draft, state: target })
      return
    }
    const id = 'found-' + key.split(':')[1]
    const config = bind
      ? {
          ...bind,
          id,
          kind: 'discovered',
          repo: item.repo,
          version: item.tag || '',
          date: item.tag ? item.at.slice(0, 10) : '',
          target: item.release || item.url,
        }
      : null
    db.exec('SAVEPOINT discover_review')
    try {
      if (config) {
        db.prepare('INSERT OR IGNORE INTO sync_sources(id) VALUES (?)').run(id)
        db.prepare('UPDATE sync_sources SET enabled=1 WHERE id=?').run(id)
        const feed = db.prepare('SELECT data FROM discover_feeds WHERE id=?').get(key)
        if (feed)
          db.prepare('UPDATE sync_sources SET stamp=?,okAt=?,info=? WHERE id=?').run(
            new Date(row.seen).toISOString(),
            new Date(row.seen).toISOString(),
            JSON.stringify({
              latest: item.tag,
              latestDate: item.at,
              history: parse(feed).length,
              preview: item.preview,
            }),
            id,
          )
        if (feed)
          for (const rel of parse(feed)) {
            db.prepare('INSERT OR IGNORE INTO sync_releases(source,tag,at,value) VALUES (?,?,?,?)').run(
              id,
              rel.tag,
              rel.at,
              JSON.stringify(rel),
            )
          }
      } else {
        db.prepare("UPDATE sync_changes SET state='superseded' WHERE source=? AND state='pending'").run(id)
      }
      db.prepare('UPDATE discover_items SET state=?,binding=? WHERE id=?').run(
        target,
        config ? JSON.stringify(config) : null,
        key,
      )
      const apply = rebuild()
      db.exec('RELEASE discover_review')
      apply()
    } catch (e) {
      db.exec('ROLLBACK TO discover_review;RELEASE discover_review')
      throw e
    }
  }
}

function validateBinding(input, item, games) {
  const name = clean(input.name),
    title = clean(input.title),
    platform = clean(input.platform),
    feature = clean(input.feature),
    note = clean(input.note)
  if (
    !name ||
    !platform ||
    !feature ||
    name.length > 95 ||
    platform.length > 28 ||
    feature.length > 360 ||
    note.length > 320
  )
    throw publicError('请核对适配名称、平台和下屏功能')
  const game = input.gameId
    ? games.find((x) => x.id === canonical(input.gameId))
    : games.find((g) => matchesTitle(g, title))
  if (input.gameId && !game) throw publicError('请选择一个现有游戏')
  if (!game && (!titleKey(title) || title.length > 80)) throw publicError('请填写新游戏名')
  const work = game
    ? { id: game.id, title: game.original || game.title, system: game.system, english: game.english }
    : { id: generatedId(title), title, system: platform }
  return { name, work, linked: !!game, platform, feature, note, gameId: work.id }
}
