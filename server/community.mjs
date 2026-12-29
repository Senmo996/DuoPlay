import { readFileSync } from 'node:fs'
import { biliClient, categories, parseBvid, publicError, safeCover } from './bilibili.mjs'

import {
  initialWorks,
  withEdition,
  validateAdapter,
  uniqueGames,
  canonical,
  titleKey,
  matchesTitle,
  generatedId,
} from './editions.mjs'

const curated = JSON.parse(readFileSync(new URL('../data/bilibili.json', import.meta.url), 'utf8'))
const defaultWords = [
  '双屏移植',
  '双屏插件 RP DUO',
  'Eden Duo',
  '双屏进化论',
  '双屏 星露谷',
  '安卓双屏版',
  'PPSSPP Duo',
  '下屏助手',
  'GBA双屏',
  '双屏版塞尔达',
  '索尔 双屏版',
  'RPDUO 下屏',
]
const defaultAuthors = [
  '愈鼎',
  '爱折腾的老鱼',
  'D777sc',
  'Blood_roc',
  '知喵~',
  'BaruaBee',
  '1MHz掌机社',
  '墨澜cxlwill',
]
const aliases = [
  ['stardew', /星露谷|stardew/i],
  ['hades', /哈迪斯(?!\s*(2|II))|Hades\b(?!\s*II)/i],
  ['balatro', /小丑牌|Balatro/i],
  ['silk', /丝之歌|silksong/i],
  ['hk', /空洞骑士(?!.*丝之歌)/],
  ['persona', /p5r|女神异闻录\s*5/i],
  ['totk', /王国之泪|王泪|totk/i],
  ['botw', /旷野之息|荒野之息|botw/i],
  ['twilight', /黄昏公主/],
  ['mc', /我的世界|minecraft/i],
  ['resonance', /最终幻想共鸣/],
  ['dread', /生存恐惧|银河战士恐惧/],
  ['mk8', /马车8|卡丁车\s*8/],
  ['ac', /动森|动物森友会/],
  ['mario', /奥德赛/],
  ['xc3', /异度(神剑|之刃)\s*3/],
  ['fe', /风花雪月/],
  ['va11', /酒保行动|VA-11/i],
  ['diablo', /暗黑破坏神(3|III)/i],
  ['ds3', /黑暗之魂(3|III)/i],
  ['blood', /血源/],
  ['nier', /尼尔.*机械纪元/],
]
const projects = {
  gbads: /\bgba[\s-]?ds\b/i,
  'gba-duo': /\bgba[\s-]?duo\b/i,
  eden: /eden[\s-]?duo/i,
  psp: /ppsspp[\s-]?duo/i,
  dsnes: /\bdsnes\b/i,
  retrods: /\bretrods\b/i,
  wii: /\bwiids\b/i,
  emulnk: /emulnk/i,
  droid: /droiddeck/i,
  pixel: /pixel\s*navigator/i,
}
const explicit = (t) => Object.values(projects).some((r) => r.test(t))
export function relevant(t, tracked = false) {
  if (
    !t ||
    /笔记本|显示器|车机|台式机|整合包|游戏包|双屏联机|vivo|壁纸|双屏手机|录屏|截图神器|客户端|浏览器|输入法|掌机评测|开箱|色差|双屏TV|网盘|竖屏短剧|维修|换屏|买哪|横评/i.test(
      t,
    )
  )
    return false
  if (explicit(t)) return true
  const device = /双屏|下屏|副屏|第二块屏|RP\s*Duo|索尔掌机|AYN\s*Thor/i.test(t)
  const focused =
    /下屏(插件|助手|伴侣|地图)|双屏(助手|进化论|改造|联动|移植|适配|模组|插件|模拟器)|移植.*双屏|双屏.*移植|双屏.*汉化|双屏.*游戏|掌机.*下屏|双屏版.*(实机|掌机|安卓|RP\s*Duo)|双屏.*发布|汉化.*双屏|安卓双屏版|GBA.*双屏|双屏.*GBA/i.test(
      t,
    )
  return (
    device &&
    (focused ||
      aliases.some(([, re]) => re.test(t)) ||
      (tracked && /掌机|版本|发布|更新|演示|适配|汉化|移植|游戏|改造/.test(t)))
  )
}
export function proposeVideo(meta) {
  const { title } = meta
  return {
    ...meta,
    category: /汉化|中文适配/.test(title)
      ? '汉化适配'
      : /教程|安装方法|如何/.test(title)
        ? '使用教程'
        : /自制|更新|发布|自己做|我[做用]|移植版/.test(title)
          ? '发布更新'
          : '实机演示',
    version: title.match(/(?:^|[^A-Za-z\d])v?(\d+\.\d+(?:\.\d+){0,2})(?!\d)/i)?.[1] || '',
    topic: title.slice(0, 65),
    summary: '',
    games: aliases.filter(([, re]) => re.test(title)).map(([g]) => g),
    projects: Object.entries(projects)
      .filter(([, re]) => re.test(title))
      .map(([id]) => id),
  }
}

const unique = (a) => Array.from(new Set(a))
export function community(
  db,
  getCatalog,
  { client = biliClient(), clock = Date.now, hours = () => 6, seed = curated, rebuild = () => {} } = {},
) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS bili_posts (bv TEXT PRIMARY KEY, mid TEXT NOT NULL, item TEXT NOT NULL, source TEXT, state TEXT NOT NULL, seen INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS bili_works(id TEXT PRIMARY KEY, definition TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS bili_options(k TEXT PRIMARY KEY,v TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS bili_runs(id INTEGER PRIMARY KEY, value TEXT NOT NULL);
 `)
  const storeWork = db.prepare('INSERT OR IGNORE INTO bili_works VALUES (?,?)')
  for (const def of initialWorks) storeWork.run(def.id, JSON.stringify(def))
  const works = () =>
    db
      .prepare('SELECT definition FROM bili_works')
      .all()
      .map((x) => JSON.parse(x.definition))
  const read = (k, alt) =>
    JSON.parse(db.prepare('SELECT v FROM bili_options WHERE k=?').get(k)?.v || 'null') ?? alt
  const store = (k, v) =>
    db.prepare('INSERT OR REPLACE INTO bili_options VALUES(?,?)').run(k, JSON.stringify(v))
  const existing = (bv) => db.prepare('SELECT * FROM bili_posts WHERE bv=?').get(bv)
  function add(v, source, state = 'pending') {
    parseBvid(v.bv)
    if (!/^\d+$/.test(v.mid) || !v.author || !v.title || !Date.parse(v.time))
      throw publicError('投稿元数据不完整')
    const copy = { ...v, cover: safeCover(v.cover) }
    return db
      .prepare('INSERT OR IGNORE INTO bili_posts VALUES(?,?,?,?,?,?)')
      .run(v.bv, v.mid, JSON.stringify(copy), source, state, clock()).changes
  }
  for (const video of seed) add(video, '编辑核对', 'published')
  const prefs = () =>
    read('options', {
      enabled: true,
      keywords: defaultWords,
      following: unique(seed.filter((v) => defaultAuthors.includes(v.author)).map((x) => x.mid)),
    })
  const list = () =>
    db
      .prepare('SELECT * FROM bili_posts ORDER BY seen DESC')
      .all()
      .map((r) => ({ ...withEdition(JSON.parse(r.item)), state: r.state, source: r.source }))
  function editions() {
    return { works: works(), posts: list().filter((v) => v.state === 'published' && v.adapter) }
  }
  function publicPosts() {
    const games = getCatalog().games
    return list()
      .filter((v) => v.state === 'published' && (!v.games.length || v.games.some((id) => games.has(id))))
      .map(({ state, source, ...v }) => ({ ...v, games: v.games.filter((id) => games.has(id)) }))
      .sort((a, b) => b.time.localeCompare(a.time))
  }
  let running = null,
    closed = false
  const last = () => read('last', 0)
  function nextAt() {
    const h = hours()
    return prefs().enabled && h ? new Date(last() + h * 3600000).toISOString() : null
  }
  function snapshot() {
    return {
      items: list(),
      works: works(),
      options: prefs(),
      running,
      nextAt: nextAt(),
      runs: db
        .prepare('SELECT value FROM bili_runs ORDER BY id DESC LIMIT 12')
        .all()
        .map((x) => JSON.parse(x.value)),
    }
  }
  function configure(input) {
    const { enabled, keywords, following } = input
    const authors = new Set(list().map((x) => x.mid))
    if (
      typeof enabled !== 'boolean' ||
      !Array.isArray(keywords) ||
      keywords.length > 35 ||
      keywords.some((x) => typeof x !== 'string' || !x.trim() || x.length > 48) ||
      !Array.isArray(following) ||
      following.some((x) => !authors.has(x))
    )
      throw publicError('请检查关键词和 UP 主列表')
    store('options', {
      enabled,
      keywords: unique(keywords.map((s) => s.trim())),
      following: unique(following),
    })
  }
  function save(v) {
    if (typeof v.topic !== 'string') throw publicError('请填写收录标题')
    const found = existing(parseBvid(v.bv))
    if (!found) throw publicError('未找到稿件', 404)
    const cur = withEdition(JSON.parse(found.item))
    if (!['pending', 'published', 'ignored'].includes(v.state)) throw publicError('无效状态')
    if (v.state === 'published' && !v.topic?.trim()) throw publicError('请填写收录标题')
    const cat = getCatalog()
    const adapter = validateAdapter(Object.hasOwn(v, 'adapter') ? v.adapter : cur.adapter)
    const additions = v.newGames ?? []
    if (!Array.isArray(additions) || additions.length > 8) throw publicError('一次可以新建最多 8 款游戏')
    const definitions = works()
    const known = [...cat.manageGames, ...definitions]
    const pending = []
    for (const entry of additions) {
      if (
        !adapter ||
        typeof entry?.title !== 'string' ||
        typeof entry?.system !== 'string' ||
        entry.title.length > 80 ||
        !titleKey(entry.title) ||
        !entry.system.trim() ||
        entry.system.length > 30
      )
        throw publicError('请填写完整的游戏名称和原作平台。')
      const same = [...known, ...pending].find((x) => matchesTitle(x, entry.title))
      pending.push(
        same || { id: generatedId(entry.title), title: entry.title.trim(), system: entry.system.trim() },
      )
    }
    if (
      !categories.includes(v.category) ||
      ![v.topic, v.summary, v.version].every((x) => typeof x === 'string') ||
      v.topic.length > 110 ||
      v.summary.length > 360 ||
      v.version.length > 36
    )
      throw publicError('分类或稿件内容不正确')
    if (
      !Array.isArray(v.games) ||
      v.games.length > 30 ||
      !v.games.every((id) => known.some((x) => x.id === canonical(id))) ||
      !Array.isArray(v.projects) ||
      !v.projects.every((id) => cat.projects.some((p) => id === p.id))
    )
      throw publicError('请检查关联的游戏或项目')
    const item = {
      ...cur,
      topic: v.topic.trim(),
      summary: v.summary.trim(),
      version: v.version.trim(),
      games: uniqueGames([...v.games, ...pending.map((x) => x.id)]),
      adapter,
      projects: unique(v.projects),
      category: v.category,
    }
    if (adapter && v.state === 'published' && !item.games.length)
      throw publicError('请关联一款游戏，或在这里新建游戏。')
    db.exec('SAVEPOINT post_edit')
    try {
      for (const def of pending)
        if (!known.some((x) => x.id === def.id)) storeWork.run(def.id, JSON.stringify(def))
      db.prepare('UPDATE bili_posts SET item=?,state=? WHERE bv=?').run(
        JSON.stringify(item),
        v.state,
        found.bv,
      )
      const swap = rebuild()
      db.exec('RELEASE post_edit')
      if (swap) swap()
    } catch (e) {
      db.exec('ROLLBACK TO post_edit; RELEASE post_edit')
      throw e
    }
  }
  async function submit(input) {
    const bv = parseBvid(input)
    const found = existing(bv)
    if (found) return { bv, exists: true, state: found.state }
    if (running) throw publicError('正在检查 B 站，请等待本轮结束再提交。', 409)
    const v = await client.video(bv)
    if (!closed) add(proposeVideo(v), '手动录入')
    return { bv, exists: false, state: 'pending' }
  }
  function rotate(arr, max, key) {
    if (!arr.length) return []
    const index = read(key, 0) % arr.length,
      n = Math.min(max, arr.length)
    store(key, (index + n) % arr.length)
    return Array.from({ length: n }, (_, i) => arr[(index + i) % arr.length])
  }
  function run(trigger = '手动检查') {
    if (running) throw publicError('B 站采集已在运行', 409)
    const config = prefs()
    const posts = list()
    const names = new Map(posts.map((v) => [v.mid, v.author]))
    const queue = [
      ...rotate(config.keywords, 6, 'keywordsAt').map((word) => ({ word, mid: '' })),
      ...rotate(config.following, 4, 'authorAt')
        .filter((id) => names.has(id))
        .map((mid) => ({ word: names.get(mid), mid })),
    ]
    const started = clock()
    const status = { trigger, started, queries: 0, checked: 0, added: 0, errors: [], words: [] }
    running = { ...status, total: queue.length, label: '读取公开搜索结果' }
    const finished = (async () => {
      try {
        const found = new Map()
        let stop = false
        const failed = (label, e) => {
          status.errors.push(label + ' · ' + e.message)
          if (/HTTP (403|412|429)|无法读取|暂时不可用/.test(e.message) || status.errors.length >= 3)
            stop = true
        }
        for (const { word, mid } of queue) {
          if (closed || stop) break
          running.label = word
          status.words.push(word)
          try {
            for (const v of await client.search(word)) {
              if (closed) return
              if ((mid && mid !== v.mid) || !relevant(v.title, !!mid) || existing(v.bv)) continue
              found.set(v.bv, { word, mid })
            }
          } catch (e) {
            failed(word, e)
          }
          running.queries = ++status.queries
        }
        for (const [bv, { word, mid }] of Array.from(found).slice(0, 12)) {
          if (closed || stop) break
          running.label = '核对稿件 ' + bv
          try {
            const data = await client.video(bv)
            if (closed) return
            if ((!mid || data.mid === mid) && relevant(data.title, !!mid)) {
              status.added += add(proposeVideo(data), mid ? 'UP 主 · ' + word : '关键词 · ' + word)
              running.added = status.added
            }
          } catch (e) {
            failed(bv, e)
          }
          running.checked = ++status.checked
        }
      } finally {
        if (!closed) {
          status.finished = clock()
          db.prepare('INSERT INTO bili_runs(value) VALUES(?)').run(JSON.stringify(status))
          db.exec(
            'DELETE FROM bili_runs WHERE id NOT IN (SELECT id FROM bili_runs ORDER BY id DESC LIMIT 60)',
          )
          store('last', status.finished)
        }
        running = null
      }
      return status
    })()
    finished.catch((e) => console.error('Bilibili:', e.message))
    return { finished }
  }
  function tick() {
    if (closed || running || !prefs().enabled || !hours()) return
    if ((!last() || Date.parse(nextAt()) <= clock()) && (prefs().keywords.length || prefs().following.length))
      return run('定时检查')
  }
  return {
    publicPosts,
    // New-site searches use the same BV ledger and review states as keyword and author scans.
    discover(meta, word) {
      return add(proposeVideo(meta), '全站发现 · ' + word)
    },
    editions,
    snapshot,
    save,
    configure,
    submit,
    run,
    tick,
    close() {
      closed = true
    },
  }
}
