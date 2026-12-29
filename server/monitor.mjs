import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { sources, seed, githubClient, gh } from './github.mjs'
import { supportKey, packVersion, group, parseManifest } from './parsers.mjs'
import { createCatalog, github } from './catalog.mjs'
import { gameHistory } from './timeline.mjs'
import { community } from './community.mjs'
import { discovery } from './discovery.mjs'
import { searchClient } from './discovery-search.mjs'

const stamp = () => new Date().toISOString()
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const decode = (item) => JSON.parse(item.value)
const err = (message, status = 400) => Object.assign(new Error(message), { status })
const publicChange = (e) => ({ ...JSON.parse(e.value), id: e.id, state: e.state, at: e.stamp })
const initial = { hours: 6, versions: true, games: false }
const isEligible = (src, rel) => {
  if (src.kind === 'discovered' && rel.feed) return true
  return rel.assets.some((file) =>
    src.kind === 'creator' || src.kind === 'discovered'
      ? /\.(zip|apk)$/i.test(file)
      : src.id === 'port-stardew'
        ? /\.zip$/i.test(file)
        : /\.apk$/i.test(file),
  )
}

export function monitor(
  file,
  { client: injected, clock = Date.now, discoveryClient, videoClient, artwork } = {},
) {
  const db = new DatabaseSync(file)
  db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS sync_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sync_sources(id TEXT PRIMARY KEY,enabled INTEGER DEFAULT 1,stamp TEXT,okAt TEXT,error TEXT,info TEXT,manifest TEXT);
  CREATE TABLE IF NOT EXISTS sync_releases(source TEXT,tag TEXT,at TEXT,value TEXT,PRIMARY KEY(source,tag));
  CREATE INDEX IF NOT EXISTS releases_by_time ON sync_releases(source,at DESC);
  CREATE TABLE IF NOT EXISTS sync_changes(id INTEGER PRIMARY KEY,source TEXT,slot TEXT,code TEXT UNIQUE,stamp TEXT,state TEXT,value TEXT);
  CREATE TABLE IF NOT EXISTS sync_runs(id INTEGER PRIMARY KEY,stamp TEXT,finish TEXT,trigger TEXT,details TEXT);
  CREATE TABLE IF NOT EXISTS catalog_edits(id TEXT PRIMARY KEY,value TEXT);
 `)
  for (const src of sources) db.prepare('INSERT OR IGNORE INTO sync_sources(id) VALUES (?)').run(src.id)
  db.prepare("UPDATE sync_runs SET finish=?,trigger=trigger||' · 上次运行中断' WHERE finish IS NULL").run(
    stamp(),
  )
  const get = (k) => db.prepare('SELECT value FROM sync_settings WHERE key=?').get(k)?.value
  const set = (k, v) => db.prepare('INSERT OR REPLACE INTO sync_settings VALUES(?,?)').run(k, v)
  const settings = () => ({ ...initial, ...JSON.parse(get('settings') || '{}') })
  const client = injected || githubClient(db)
  const info = (id) => db.prepare('SELECT * FROM sync_sources WHERE id=?').get(id)
  const log = (id) =>
    db.prepare('SELECT value FROM sync_releases WHERE source=? ORDER BY at DESC,tag DESC').all(id).map(decode)
  const upsert = db.prepare('INSERT OR REPLACE INTO sync_releases VALUES(?,?,?,?)')
  const active = () =>
    db.prepare("SELECT * FROM sync_changes WHERE state='published' ORDER BY id").all().map(publicChange)
  let catalog
  const build = () =>
    createCatalog(
      active(),
      db.prepare('SELECT value FROM catalog_edits').all().map(decode),
      get('published'),
      { ...bili.editions(), discovered: finder.published() },
      artwork,
    )
  const bili = community(db, () => catalog, {
    clock,
    client: videoClient,
    hours: () => settings().hours,
    rebuild: () => {
      const next = refresh()
      return () => {
        catalog = next
      }
    },
  })
  const online = discoveryClient || searchClient()
  const finder = discovery(db, {
    catalog: () => catalog,
    bili,
    knownSources: sources,
    ghClient: online,
    videoClient,
    clock,
    hours: () => settings().hours,
    rebuild: () => {
      const next = refresh()
      return () => {
        catalog = next
      }
    },
  })
  const tracked = () => [...sources, ...finder.published()]
  catalog = build()
  let progress = null,
    timer,
    closed = false
  const nextAt = () => {
    const hours = settings().hours
    return hours ? new Date(Number(get('last') || 0) + hours * 3600000).toISOString() : null
  }
  const snapshot = () => ({
    settings: settings(),
    bili: bili.snapshot(),
    discovery: finder.snapshot(),
    nextAt: nextAt(),
    progress,
    updated: get('published') || null,
    releases: db.prepare("SELECT count(*) AS n FROM sync_releases WHERE source NOT LIKE 'pkg:%'").get().n,
    commits: db.prepare("SELECT count(*) AS n FROM sync_releases WHERE source LIKE 'pkg:%'").get().n,
    sources: tracked().map((s) => {
      const row = info(s.id)
      return {
        ...s,
        ...JSON.parse(row.info || '{}'),
        stamp: row.stamp,
        enabled: !!row.enabled,
        error: row.error,
        okAt: row.okAt,
      }
    }),
    changes: db
      .prepare("SELECT * FROM sync_changes WHERE state!='superseded' ORDER BY id DESC")
      .all()
      .map(publicChange),
    runs: db
      .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 25')
      .all()
      .map((r) => ({ ...r, details: JSON.parse(r.details) })),
    games: catalog.manageGames,
    total: catalog.overview.total,
  })
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const out = fn()
      db.exec('COMMIT')
      return out
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function refresh() {
    set('published', stamp())
    return build()
  }
  function propose(slot, signature, value, auto) {
    const code = hash([slot, signature])
    if (db.prepare('SELECT id FROM sync_changes WHERE code=?').get(code)) return null
    db.prepare("UPDATE sync_changes SET state='superseded' WHERE slot=? AND state='pending'").run(slot)
    const next = auto ? 'published' : 'pending'
    db.prepare('INSERT INTO sync_changes(source,slot,code,stamp,state,value) VALUES (?,?,?,?,?,?)').run(
      value.source,
      slot,
      code,
      stamp(),
      next,
      JSON.stringify(value),
    )
    return next
  }
  function versions(src, list, prefs) {
    if (src.kind === 'bundle') return []
    const base =
      src.kind === 'port'
        ? seed.ports.find((p) => 'port-' + p.id === src.id)
        : src.kind === 'creator' || src.kind === 'discovered'
          ? src
          : seed.profiles.find((x) => x.id === src.id)
    const previous = active()
      .reverse()
      .find((x) => x.source === src.id && x.type === 'release')
    const version = previous?.version || src.version
    const at = list.find((r) => r.tag === version)?.at || previous?.date || base.date || ''
    const delta = []
    // Stable and test streams stay separate. A prerelease is never auto-published.
    for (const pre of [false, true]) {
      const newest = list.find((r) => r.pre === pre && isEligible(src, r))
      if (!newest || newest.tag === version || newest.at <= at) continue
      const value = {
        type: 'release',
        source: src.id,
        title: src.name,
        version: newest.tag,
        before: version,
        date: newest.at.slice(0, 10),
        pre,
        url: github(newest.url),
        note: newest.note.slice(0, 650),
      }
      delta.push(propose(src.id + ':' + (pre ? 'pre' : 'stable'), newest.tag, value, !pre && prefs.versions))
    }
    return delta.filter(Boolean)
  }
  function compatible(src, rows, previous, prefs) {
    const base = seed.matches.filter((r) => r[0] === group(src.id))
    const earlier = previous ? JSON.parse(previous) : base
    if (earlier.length > 5 && rows.length < earlier.length * 0.65)
      throw Error('兼容表条目大幅减少，暂停导入，请检查上游格式')
    const current = new Map(rows.map((r) => [supportKey(r), r]))
    const former = new Map(earlier.map((r) => [supportKey(r), r]))
    const original = new Map(base.map((r) => [supportKey(r), r]))
    const delta = []
    const removed = [
      ...new Set([...earlier, ...base].filter((r) => !current.has(supportKey(r))).map(supportKey)),
    ].length
    for (const [key, row] of current) {
      const old = former.get(key) || original.get(key)
      const version = packVersion(row)
      const changed = old && version && version !== packVersion(old)
      const modified = old && previous && (row[3] !== old[3] || row[4] !== old[4] || row[5] !== old[5])
      if (old && !changed && !modified) continue
      const updated = [...row]
      // Keep the existing Chinese title and search aliases when an upstream panel changes.
      const local = original.get(key)
      if (local) {
        updated[1] = local[1]
        updated[2] = local[2]
        updated[8] = local[8]
        if (changed && !modified) updated[3] = local[3]
      }
      if (!updated[7]) updated[7] = stamp().slice(0, 10)
      const rel = version || ''
      const value = {
        source: src.id,
        type: old ? 'support' : 'game',
        title: updated[2],
        version: rel,
        before: old ? packVersion(old) : '',
        date: updated[7],
        url: github(updated[5]),
        note: updated[3],
        row: updated,
      }
      const safe =
        updated[5].toLowerCase().startsWith((gh(src.repo) + '/').toLowerCase()) &&
        !/预发布|beta|preview|test\./i.test(updated[4] + ' ' + version) &&
        (!old || !!local || active().some((x) => x.row && supportKey(x.row) === key))
      const status = propose(
        'support:' + key,
        [version, row[3], row[4], row[5]],
        value,
        safe && (old ? !!changed && prefs.versions : prefs.games),
      )
      if (status) delta.push(status)
    }
    return { delta, removed }
  }
  async function collect(src, cached) {
    const saved = info(src.id),
      fields = JSON.parse(saved.info || '{}')
    const startStats = client.stats?.()
    const problems = []
    let list,
      parsed,
      historyDelta = 0
    try {
      list =
        src.kind === 'discovered' && !process.env.DUOPLAY_GITHUB_TOKEN && !process.env.GITHUB_TOKEN
          ? await online.feed(src.repo)
          : await client.releases(src, { cached })
    } catch (e) {
      problems.push('版本记录 · ' + e.message)
    }
    if (src.file)
      try {
        const text = await client.manifest(src, { cached })
        parsed = parseManifest(src, text, list || log(src.id))
      } catch (e) {
        problems.push('支持清单 · ' + e.message)
      }
    const packages = []
    if (src.id === 'droid' && client.packageCommits) {
      for (const row of (parsed || []).filter((x) => x[8].startsWith('packages/'))) {
        if (closed) return
        try {
          packages.push([supportKey(row), await client.packageCommits(src, row[8], { cached })])
        } catch (e) {
          problems.push(row[2] + ' · ' + e.message)
        }
      }
    }
    if (closed) return
    const result = transaction(() => {
      for (const [key, entries] of packages) {
        for (const r of entries) upsert.run('pkg:' + key, r.tag, r.at, JSON.stringify(r))
      }
      const changes = []
      const prefs = settings()
      if (list) {
        const seen = new Set(log(src.id).map((x) => x.tag))
        for (const rel of list) {
          github(rel.url)
          if (!seen.has(rel.tag)) historyDelta++
          upsert.run(src.id, rel.tag, rel.at, JSON.stringify(rel))
        }
        fields.history = log(src.id).length
        fields.latest = list[0]?.tag || ''
        fields.latestDate = list[0]?.at || ''
        fields.stable = list.find((r) => !r.pre)?.tag || ''
        fields.preview = !!list[0]?.pre
        changes.push(...versions(src, list, prefs))
      }
      let manifest = saved.manifest
      if (parsed) {
        const r = compatible(src, parsed, saved.manifest, prefs)
        fields.count = parsed.length
        fields.removed = r.removed
        changes.push(...r.delta)
        manifest = JSON.stringify(parsed)
      }
      const error = problems.join(' / ')
      const now = stamp()
      const stats = client.stats?.()
      fields.cached = !!stats && stats.hits > startStats.hits && stats.network === startStats.network
      db.prepare('UPDATE sync_sources SET stamp=?,okAt=?,error=?,info=?,manifest=? WHERE id=?').run(
        now,
        error ? saved.okAt : now,
        error || null,
        JSON.stringify(fields),
        manifest,
        src.id,
      )
      const published = changes.filter((x) => x === 'published').length
      const next = published ? refresh() : null
      return {
        next,
        row: {
          id: src.id,
          error,
          history: historyDelta,
          published,
          pending: changes.length - published,
          count: fields.count,
          cached: fields.cached,
        },
      }
    })
    if (result.next) catalog = result.next
    return result.row
  }
  function run(id = '', trigger = '手动采集', cached = false) {
    if (progress) throw err('已有采集任务正在运行', 409)
    const tasks = tracked().filter((s) => (id ? s.id === id : info(s.id).enabled))
    if (!tasks.length) throw err('没有可采集的项目')
    const start = stamp(),
      details = []
    const job = Number(
      db.prepare('INSERT INTO sync_runs(stamp,trigger,details) VALUES(?,?,?)').run(start, trigger, '[]')
        .lastInsertRowid,
    )
    progress = { job, start, total: tasks.length, done: 0, current: '', trigger }
    const finished = (async () => {
      try {
        for (const src of tasks) {
          if (closed) return
          progress.current = src.name
          try {
            const row = await collect(src, cached)
            if (closed) return
            details.push(row)
          } catch (e) {
            if (closed) return
            db.prepare('UPDATE sync_sources SET stamp=?,error=? WHERE id=?').run(stamp(), e.message, src.id)
            details.push({ id: src.id, error: e.message })
          }
          progress.done++
          db.prepare('UPDATE sync_runs SET details=? WHERE id=?').run(JSON.stringify(details), job)
        }
      } finally {
        if (!closed) {
          db.prepare('UPDATE sync_runs SET finish=? WHERE id=?').run(stamp(), job)
          db.prepare(
            'DELETE FROM sync_runs WHERE id NOT IN (SELECT id FROM sync_runs ORDER BY id DESC LIMIT 100)',
          ).run()
          if (!id) set('last', String(clock()))
        }
        progress = null
      }
      return details
    })()
    finished.catch((e) => console.error('DuoPlay sync:', e.message))
    return { job, finished }
  }
  function decision(id, action) {
    const change = db.prepare('SELECT * FROM sync_changes WHERE id=?').get(id)
    if (!change) throw err('变更不存在', 404)
    const allowed = {
      pending: ['publish', 'ignore'],
      ignored: ['reopen'],
      published: ['undo'],
      reverted: ['reopen'],
    }
    if (!allowed[change.state]?.includes(action)) throw err('这条变更已被处理，请刷新', 409)
    if (
      db
        .prepare("SELECT id FROM sync_changes WHERE slot=? AND id>? AND state IN ('pending','published')")
        .get(change.slot, id)
    )
      throw err('请先处理同一项较新的变更', 409)
    const target = { publish: 'published', ignore: 'ignored', reopen: 'pending', undo: 'reverted' }[action]
    catalog = transaction(() => {
      db.prepare('UPDATE sync_changes SET state=? WHERE id=?').run(target, id)
      return refresh()
    })
  }
  function edit(input) {
    if (!catalog.manageGames.some((g) => g.id === input.id)) throw err('游戏不存在', 404)
    if (
      typeof input.title !== 'string' ||
      input.title.length > 150 ||
      typeof input.aliases !== 'string' ||
      input.aliases.length > 350 ||
      typeof input.hidden !== 'boolean'
    )
      throw err('请检查标题、关键词和展示状态')
    const v = { id: input.id, title: input.title.trim(), aliases: input.aliases.trim(), hidden: input.hidden }
    catalog = transaction(() => {
      db.prepare('INSERT OR REPLACE INTO catalog_edits VALUES(?,?)').run(v.id, JSON.stringify(v))
      return refresh()
    })
  }
  function configure(body) {
    if (
      ![0, 1, 3, 6, 12, 24].includes(body.hours) ||
      typeof body.versions !== 'boolean' ||
      typeof body.games !== 'boolean'
    )
      throw err('采集设置无效')
    set('settings', JSON.stringify({ hours: body.hours, versions: body.versions, games: body.games }))
  }
  function tick() {
    if (
      !progress &&
      !closed &&
      nextAt() &&
      Date.parse(nextAt()) <= clock() &&
      tracked().some((s) => info(s.id).enabled)
    )
      return run('', '定时采集', 'recent')
  }
  function schedule() {
    if (timer) return
    const check = () => {
      tick()
      if (!finder.running) bili.tick()
      finder.tick()
    }
    timer = setInterval(check, 30000)
    timer.unref()
    check()
  }
  return {
    snapshot,
    bili,
    finder,
    run,
    tick,
    schedule,
    configure,
    decision,
    edit,
    get catalog() {
      return catalog
    },
    source(id, enabled) {
      if (!tracked().some((item) => item.id === id) || typeof enabled !== 'boolean') throw err('无效的采集源')
      db.prepare('UPDATE sync_sources SET enabled=? WHERE id=?').run(+enabled, id)
    },
    history(game, option, params) {
      return gameHistory(game, option, log, params, active())
    },
    close() {
      closed = true
      clearInterval(timer)
      finder.close()
      bili.close()
      db.close()
    },
  }
}
