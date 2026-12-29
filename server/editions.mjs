import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { creatorRepos } from './github.mjs'
import { parseBvid, videoUrl, safeCover, publicError } from './bilibili.mjs'

const data = JSON.parse(readFileSync(new URL('../data/author-games.json', import.meta.url), 'utf8'))
export const initialWorks = data.games
// Only known equivalents. Neither loose text matches nor overlapping franchise names
// justify merging a sequel, mod or remake into a different work.
export const equivalents = new Map([
  ['game-d62b2413a5b5', 'alttp'],
  ['game-396f6082bf43', 'ff7'],
  ['game-6484f2546165', 'game-8d19c51606ec'],
  ['game-0d56bcb756c8', 'p3p'],
  ['game-92458b912354', 'game-3d1a83dac58e'],
  ['game-09fdbd666371', 'game-a3fac450eb30'],
  ['game-d1b5e4f87b2d', 'game-5e05b6d2f82b'],
  ['game-8dd32684d31a', 'isaac'],
  // Localized versions, console ports and numbered EXE editions with shared packs.
  ['game-1c14379372f6', 'game-9f86723c00c4'], // Mother 3, English patch
  ['game-f7ffd6a30bf9', 'game-73413c935b9a'], // Aria of Sorrow, Russian patch
  ['game-55c53ad173f5', 'game-a0e17c92e2e0'], // EXE 3 Blue
  ['game-31017ac91cec', 'game-a0e17c92e2e0'], // EXE 3 Blue / White
  ['game-07b27343670c', 'game-13798d5054cf'], // EXE 4 Red Sun
  ['game-50d2056744f1', 'game-13798d5054cf'], // EXE 4 Red Sun / Blue Moon
  ['game-ed1e72f6fdbe', 'game-05aa26cb1d18'], // EXE 5 Team Colonel
  ['game-3b5d314b33b9', 'game-f38ec35ab45c'], // EXE 6 Gregar
  ['game-1359229e2127', 'game-2ac469d8f4ff'], // Super Mario World
  ['game-4eb0205fd068', 'game-a77cff69ce47'], // Yoshi's Island
  ['game-f53d76b7d712', 'game-436987e6d799'], // Classic NES Series: Metroid
  ['game-c5e9e39a4fb2', 'alttp'], // GBA Four Swords cartridge
  ['game-056170354fa7', 're4'], // Resident Evil 4 Wii Edition
  ['ff3', 'game-980467855685'], // Final Fantasy Pixel Remasters
  ['ff4', 'game-da4da969fbf3'],
  ['ff5', 'game-1caafd4671f6'],
  ['ff6', 'game-8d19c51606ec'],
])
export const canonical = (id) => equivalents.get(id) || id
export const uniqueGames = (ids) => [...new Set(ids.map(canonical))]
export const titleKey = (title) =>
  title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·:：、，。!《》()（）'’\-_]/g, '')
export const generatedId = (title) =>
  'author-' + createHash('sha256').update(titleKey(title)).digest('hex').slice(0, 14)

// Keep the hash input for legacy IDs unchanged. Compare only verified names,
// never project descriptions, abbreviations from release notes or ROM codes.
export const nameKey = (name) =>
  titleKey(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(?:精灵宝可梦|口袋妖怪|神奇宝贝)/g, '宝可梦')
    .replace(/马里奥/g, '马力欧')
    .replace(/瓦里奥/g, '瓦力欧')
    .replace(/火焰纹章/g, '火焰之纹章')
    .replace(/密特罗德/g, '银河战士')
export function matchesTitle(game, title) {
  const key = nameKey(title)
  return (
    !!key &&
    [game.title, game.original, game.english, ...(game.otherTitles || [])].some(
      (label) => !!label && nameKey(label) === key,
    )
  )
}

export function repoURL(input) {
  if (!input) return ''
  const match = String(input)
    .trim()
    .replace(/\/$/, '')
    .match(
      /^https:\/\/github\.com\/([a-zA-Z0-9][a-zA-Z0-9-]*)\/([a-zA-Z0-9_.-]+)(\/releases(?:\/(?:latest|tag\/[a-zA-Z0-9_.+-]+))?)?$/,
    )
  if (!match || [match[2], match[3]?.split('/').at(-1)].some((s) => s === '.' || s === '..'))
    throw publicError('只支持 GitHub 仓库或该仓库的 Releases 页面。')
  return match[0]
}
export function validateAdapter(obj) {
  if (obj === null || obj === undefined) return null
  if (
    !obj ||
    typeof obj.name !== 'string' ||
    !obj.name.trim() ||
    obj.name.length > 95 ||
    typeof obj.note !== 'string' ||
    obj.note.length > 320 ||
    typeof obj.github !== 'string'
  )
    throw publicError('请检查适配名称、版本说明和 GitHub 地址。')
  if (obj.system != null && (typeof obj.system !== 'string' || obj.system.length > 28))
    throw publicError('请检查适配平台。')
  return {
    name: obj.name.trim(),
    note: obj.note.trim(),
    github: repoURL(obj.github),
    system: obj.system?.trim() || '',
  }
}
export function withEdition(v) {
  const meta = data.releases[v.bv]
  // A deliberately cleared binding (null) must not be recreated on restart.
  const initial = meta && !Object.hasOwn(v, 'adapter') ? meta : null
  return {
    ...v,
    adapter: initial?.adapter ?? v.adapter ?? null,
    games: uniqueGames(initial?.games || v.games),
  }
}
export function bundledEditions() {
  const items = JSON.parse(readFileSync(new URL('../data/bilibili.json', import.meta.url), 'utf8'))
  return { works: initialWorks, posts: items.map(withEdition) }
}

const repoName = (url) => (url ? new URL(url).pathname.split('/').slice(1, 3).join('/') : '')
export function attachEditions(games, { works, posts, discovered = [] }, changes) {
  for (const game of games.values()) {
    for (const o of game.options) {
      o.platform = game.system
      o.origin = 'github'
      o.author = o.project === 'gba-duo' ? o.note.split(' · ')[0] : repoName(o.source).split('/')[0]
    }
  }
  for (const [old, id] of equivalents) {
    const from = games.get(old),
      to = games.get(id)
    if (!from || !to) continue
    to.aliases.push(...from.aliases, from.title, from.english)
    to.otherTitles.push(...from.otherTitles, from.title, from.english)
    for (const o of from.options) {
      o.workId = old
      o.edition = from.title
      if (from.art) o.art = from.art
      if (from.screen) o.screen = from.screen
    }
    to.options.push(...from.options)
    games.delete(old)
  }
  // Approved repositories are individual ports, so they can share a game with
  // both the built-in sources and an independently published video edition.
  for (const src of discovered) {
    let game = games.get(canonical(src.gameId))
    if (!game) {
      game = {
        id: src.gameId,
        title: src.work.title,
        system: src.platform,
        english: src.work.english || src.work.title,
        art: null,
        options: [],
        aliases: [],
      }
      games.set(game.id, game)
    }
    const repo = repoURL('https://github.com/' + src.repo)
    if (game.options.some((o) => repoName(o.source).toLowerCase() === src.repo.toLowerCase())) continue
    const live = changes.filter((c) => c.type === 'release' && c.source === src.id).at(-1)
    const target = repoURL(live?.url || src.target)
    game.options.push({
      project: 'ports',
      channel: src.id,
      name: src.name,
      origin: 'github',
      author: src.repo.split('/')[0],
      platform: src.platform,
      kind: '社区移植',
      feature: src.feature,
      note: src.note,
      requirement: '',
      version: live?.version || src.version,
      date: live?.date || src.date,
      source: repo,
      target,
      label: target === repo ? '查看 GitHub 项目' : 'GitHub 发布页',
    })
    game.aliases.push(src.repo, src.work.title)
  }
  const definitions = new Map(works.map((w) => [w.id, w]))
  const groups = new Map()
  for (const post of posts) {
    if (!post.adapter || !post.mid || !/^\d+$/.test(post.mid)) continue
    for (const game of uniqueGames(post.games)) {
      const key = game + ':' + post.mid
      if (!groups.has(key)) groups.set(key, { game, entries: [] })
      groups.get(key).entries.push(post)
    }
  }
  for (const { game: id, entries } of groups.values()) {
    entries.sort((a, b) => b.time.localeCompare(a.time) || b.bv.localeCompare(a.bv))
    const post = entries[0]
    let game = games.get(id)
    if (!game) {
      const work = definitions.get(id)
      if (!work) continue
      game = {
        id,
        title: work.title,
        system: work.system,
        english: work.english || work.title,
        aliases: [work.aliases || ''],
        art: safeCover(post.cover) || null,
        options: [],
      }
      games.set(id, game)
    }
    const adapter = validateAdapter(post.adapter)
    const linked = entries.find((x) => x.adapter.github)
    const git = repoURL(linked?.adapter.github)
    const video = videoUrl(parseBvid(post.bv))
    const repo = repoName(git)
    const known = creatorRepos.find((s) => s.repo.toLowerCase() === repo.toLowerCase())
    const published = known && changes.filter((c) => c.type === 'release' && c.source === known.id).at(-1)
    const target = published?.url || git || video
    const version = published?.version || known?.version || post.version
    const date =
      published?.date ||
      known?.date ||
      new Date(Date.parse(post.time) + 8 * 3600000).toISOString().slice(0, 10)
    const videos = entries.map((v) => ({
      bv: v.bv,
      time: v.time,
      version: v.version,
      summary: v.summary || v.topic,
      topic: v.topic,
    }))
    const binding = { mid: post.mid, author: post.author, video, videos }
    const exact = git
      ? game.options.filter(
          (o) => o.project === 'ports' && repoName(o.source).toLowerCase() === repo.toLowerCase() && !o.mid,
        )
      : []
    if (exact.length === 1) {
      Object.assign(exact[0], binding)
    } else {
      game.options.push({
        ...binding,
        project: 'bilibili',
        channel: known?.id || '',
        origin: git ? 'github' : 'bilibili',
        name: adapter.name,
        kind: post.category === '汉化适配' ? '汉化适配' : '作者适配',
        platform: adapter.system || game.system,
        version,
        date,
        source: git || video,
        target,
        label: git ? (git.includes('/releases') ? 'GitHub 下载' : '查看 GitHub 项目') : '查看 B 站原视频',
        feature: post.summary || post.topic,
        note: adapter.note,
        requirement: '',
      })
    }
    game.aliases.push(post.author, adapter.name, ...entries.map((x) => x.bv))
  }
}
