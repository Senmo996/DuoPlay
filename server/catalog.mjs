import { originalKey, clean, summary, queryLibrary } from '../shared/library.mjs'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

function read(name) {
  return JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url), 'utf8'))
}
import { seed } from './github.mjs'
import { attachEditions, bundledEditions, canonical } from './editions.mjs'
import { supportKey, releaseTag, lineage } from './parsers.mjs'
import { readYoudian } from './youdian.mjs'
const covers = read('covers'),
  storeArt = read('store-art'),
  retro = read('retro'),
  names = read('titles'),
  previews = read('screens')

// Shared packs remain distinct from the individual games that they support.
// Display their real boxes together, in the same order as their Chinese title.
const sharedBoxes = {
  oracle: ['game-5e05b6d2f82b', 'game-db92d56ab9e9'],
  'game-c19dcc75ea72': ['game-aef360dcf3f4', 'game-0b480e2dc717'],
  'game-43911c93227d': ['game-d1c40fca3d20', 'game-215d86483822', 'emerald'],
}

function packTitle(name) {
  if (/Pause Menu/.test(name)) return '暂停菜单'
  if (/Menu/.test(name)) return '游戏菜单'
  if (/Early Preview/.test(name)) return '面板预览版'
  if (/RU \(Shedevr\)/.test(name)) return '俄语版面板'
  if (/Royal Chronicle/.test(name)) return '皇家编年史面板'
  return '互动面板'
}
const numerals = [
  '',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
]
function numberAliases(label) {
  if (label === '最终幻想 I·II') return ['最终幻想 1+2', 'FF 1+2', 'Final Fantasy 1 & 2']
  const match =
    /^(最终幻想|勇者斗恶龙|龙战士|黑暗之魂|银河战士|真女神转生|哈迪斯|巫术|上古卷轴|宝可梦：奥德赛)\s+([IVX]+)(?![A-Za-z])/.exec(
      label,
    )
  if (!match) return []
  const n = numerals.indexOf(match[2])
  if (n < 1) return []
  const series =
    {
      最终幻想: ['Final Fantasy', 'FF'],
      勇者斗恶龙: ['Dragon Quest', 'DQ'],
      龙战士: ['Breath of Fire'],
      黑暗之魂: ['Dark Souls'],
    }[match[1]] || []
  const suffix = label.includes('HD-2D') ? ' HD-2D' : ''
  return [label.replace(match[2], String(n)), ...series.map((word) => word + ' ' + n + suffix)]
}
export function github(str) {
  const u = new URL(str)
  if (
    u.origin !== 'https://github.com' ||
    u.username ||
    u.password ||
    !/^\/[\w.-]+\/[\w.-]+/.test(u.pathname)
  )
    throw Error('Only GitHub project URLs are allowed: ' + str)
  return u.href
}

// All mutable indexes belong to one catalog generation. Build a replacement before swapping it in.
export function createCatalog(
  changes = [],
  overrides = [],
  updated = '',
  editions = bundledEditions(),
  artwork = readYoudian(),
  localFiles = true,
) {
  const hasFile = (src) => localFiles && existsSync(new URL('../public' + src, import.meta.url))
  const { profiles, ports, matches } = structuredClone(seed)
  const edits = new Map(overrides.map((v) => [canonical(v.id), v]))
  for (const v of overrides) if (canonical(v.id) === v.id) edits.set(v.id, v)
  const items = new Map(matches.map((row, i) => [supportKey(row), i]))
  for (const change of changes) {
    const { source, type, row, version, date, url } = change
    if (type === 'release') {
      const port = ports.find((p) => 'port-' + p.id === source)
      if (port) {
        Object.assign(port, { version, date, release: github(url) })
        continue
      }
      const project = profiles.find((p) => p.id === source)
      if (project) {
        Object.assign(project, { version, date })
        for (const match of matches)
          if (match[0] === source && source !== 'gba-duo' && source !== 'eden') {
            if (source === 'wii' && match[4].includes('预发布') !== !!change.pre) continue
            match[6] = github(url)
            match[7] = date
          }
      }
    } else if (row) {
      const key = supportKey(row),
        i = items.get(key)
      if (i === undefined) {
        items.set(key, matches.length)
        matches.push(row)
      } else matches[i] = row
    }
  }
  const projectById = new Map(profiles.map((p) => [p.id, p]))
  const games = new Map()
  const keys = new Map()
  const preferred = [
    'botw',
    'stardew',
    'hk',
    'persona',
    'mc',
    'silk',
    'balatro',
    'mario',
    'arceus',
    'nier',
    'mk8',
    'hades',
    'ac',
    'ds3',
    'fe',
    'sts',
    'p3p',
    'dread',
    'skyrim',
    'ff9',
    'totk',
    'witcher',
    'ff7',
    'p4g',
  ]
  const shortNames = {
    NGC: 'GameCube',
    SFC: 'SNES',
    FC: 'NES',
    MD: 'Genesis',
    Switch: 'NS',
    PC: 'Windows',
    PSP: 'PlayStation Portable',
    GBA: 'Game Boy Advance',
  }
  const ids = new Map()
  const keyOf = (system, title) =>
    system +
    '|' +
    originalKey(
      title
        .replace(/ Purah Pad$/, '')
        .replace('Zoids: Legacy', 'Zoids Legacy')
        .replace('Mega Man Battle Network 1', 'Mega Man Battle Network')
        .replace('Buu’s', "Buu's"),
    )
  function getOrCreate(system, title, port) {
    const key = keyOf(system, title)
    if (keys.has(key)) return keys.get(key)
    const [cn, art, ...synonyms] = names[title] || []
    const file = port?.id || (system === 'Switch' && title === 'Persona 3 Portable' ? 'p3p' : art)
    const classic = retro[system + '|' + title]?.[0]
    const image = file && covers[file] ? '/covers/' + file + '.jpg' : null
    const id =
      file && !games.has(file) ? file : 'game-' + createHash('sha256').update(key).digest('hex').slice(0, 12)
    const game = {
      id,
      title: port?.name || cn || title,
      english: title,
      system,
      art: image ? (hasFile(image) ? image : storeArt[file] || null) : null,
      otherTitles: [
        ...(cn && port?.name && cn !== port.name ? [cn] : []),
        ...synonyms,
        ...numberAliases(port?.name || cn || title),
      ],
      screen: classic && hasFile('/retro/' + classic) ? '/retro/' + classic : undefined,
      options: [],
      aliases: [],
    }
    games.set(id, game)
    keys.set(key, game)
    return game
  }
  for (const p of ports) {
    const g = getOrCreate(p.platform, p.english, p)
    g.options.push({
      project: 'ports',
      channel: 'port-' + p.id,
      name: p.project,
      kind: p.kind,
      feature: p.desc,
      note: p.req,
      requirement: '',
      version: p.version,
      date: p.date,
      source: github(p.repository),
      target: github(p.release),
      label: 'GitHub 下载',
    })
  }
  for (const [project, system, title, feature, note, guide, target, date, terms] of matches) {
    const p = projectById.get(project)
    const g = getOrCreate(system, title)
    let name = p.name
    if (project === 'gba-duo')
      name +=
        ' · ' +
        (terms
          .split(' ')
          .slice(0, -1)
          .join(' ')
          .split(/\s+[a-z0-9-]{3,}(?=\s+[\u3400-\u9fff]|$)/)[0] || 'Companion')
    if (project === 'eden' && title.includes('Tears of the Kingdom'))
      name += title.includes('Purah Pad') ? ' · Purah Pad' : ' · 标准版'
    const infoOnly = project === 'droid' && !target.includes('/releases/')
    let dest = target
    if (project === 'wii' && note.includes('预发布') && !dest.includes('/tag/'))
      dest = p.repository + '/releases/tag/v2.1.4'
    if (project === 'gba-duo') dest = guide
    const version =
      project === 'eden'
        ? releaseTag(target).slice(lineage(releaseTag(target)).length + 1)
        : (project === 'wii' || project === 'droid') && dest.includes('/tag/')
          ? releaseTag(dest)
          : project === 'gba-duo'
            ? note.match(/v[\d.]+/)?.[0]
            : p.version
    g.options.push({
      project,
      channel: project,
      ref: supportKey([project, system, title, feature, note, guide, target]),
      original: title,
      name: project === 'gba-duo' ? 'GBADuo · ' + packTitle(name) : name,
      kind: p.kind,
      feature,
      note,
      requirement: p.req,
      version: version || '',
      date,
      source: github(guide),
      target: github(dest),
      host: ['gba-duo', 'eden'].includes(project) ? github(p.repository + '/releases') : null,
      label: infoOnly ? 'GitHub 安装说明' : project === 'gba-duo' ? 'GitHub 适配包' : 'GitHub 下载',
    })
    g.aliases.push(terms, title, name)
  }
  attachEditions(games, editions, changes)
  for (const game of games.values()) {
    // Choose artwork only after stable IDs and version links have been resolved.
    game.otherTitles = [...new Set(game.otherTitles || [])]
    const local = artwork.get(game.id)
    if (local && !covers[game.id]) Object.assign(game, local)
    const pair = sharedBoxes[game.id]
    if (!game.art && pair?.every((id) => artwork.has(id) && !edits.get(id)?.hidden)) {
      game.boxes = pair.map((id) => ({ ...artwork.get(id), title: games.get(id).title }))
      Object.assign(game, artwork.get(pair[0]))
    }
    for (const o of game.options) {
      const variant = o.workId && artwork.get(o.workId)
      if (variant) Object.assign(o, variant)
      if (!game.art && o.art) Object.assign(game, { art: o.art, artSource: o.artSource })
    }
    // Different companion packs can target the same console port.
    for (const o of game.options) {
      if (o.art || o.platform === game.system) continue
      const samePort = game.options.find((other) => other.platform === o.platform && other.art)
      if (samePort) Object.assign(o, { art: samePort.art, artSource: samePort.artSource })
    }
    // The two older snapshot mappings point to Dragon Warrior III and a
    // Pokémon bonus disc. They are unsuitable even as optional screenshots.
    const screen = game.screen
    delete game.screen
    if (
      screen &&
      !pair &&
      !['game-440d957eda89', 'game-dfecb2bc547a'].includes(game.id) &&
      existsSync(new URL('../public' + screen, import.meta.url))
    )
      game.options[0].screen = screen
    game.systems = [...new Set(game.options.map((o) => o.platform))]
    game.videoOnly = game.options.every((o) => o.origin === 'bilibili')
    game.hasAuthors = game.options.some((o) => !!o.mid)
    const override = edits.get(game.id)
    game.originalTitle = game.title
    if (override?.title) {
      game.aliases.push(game.title)
      game.title = override.title
    }
    if (override?.aliases) game.aliases.push(override.aliases)
    game.hidden = !!override?.hidden
    const names = [
      game.title,
      game.english,
      ...game.otherTitles,
      game.system,
      ...game.systems.flatMap((s) => [s, shortNames[s] || '']),
      ...game.aliases,
      ...game.options.flatMap((o) => [o.name, o.author, o.kind, o.note, o.feature]),
    ]
    ids.set(game.id, clean(names.join(' ')))
    delete game.aliases
    if (previews[game.id]) {
      const src = '/preview/' + game.id + '.webp'
      game.options[0].preview = hasFile(src) ? src : previews[game.id]
    }
    game.date =
      game.options
        .map((o) => o.date)
        .sort()
        .at(-1) || ''
    game.projects = [...new Set(game.options.map((o) => o.project))]
    if (game.hasAuthors && !game.projects.includes('bilibili')) game.projects.push('bilibili')
    game.count = game.options.length
    game.kind = game.videoOnly ? 'B 站独有' : game.options[0].kind
    game.subtitle = game.options[0].name.split(' · ')[0]
  }
  const manageGames = [...games.values()].map((g) => ({
    id: g.id,
    title: g.title,
    original: g.originalTitle,
    english: g.english,
    otherTitles: g.otherTitles,
    art: g.art,
    artSource: g.artSource,
    aliases: edits.get(g.id)?.aliases || '',
    hidden: g.hidden,
    system: g.system,
    count: g.count,
  }))
  for (const g of games.values()) if (g.hidden) games.delete(g.id)
  const projects = profiles.map((p) => ({
    ...p,
    repository: github(p.repository),
    guide: github(p.guide),
    total: [...games.values()].filter((g) => g.projects.includes(p.id)).length,
    count: [...games.values()].reduce((k, g) => k + g.options.filter((o) => o.project === p.id).length, 0),
  }))
  const rank = (g) =>
    preferred.includes(g.id) ? preferred.indexOf(g.id) : covers[g.id] ? 30 : g.art ? 50 : 100
  const sorted = [...games.values()].sort(
    (a, b) => rank(a) - rank(b) || b.count - a.count || a.title.localeCompare(b.title, 'zh-CN'),
  )
  const pinned = (ids) => ids.filter((id) => games.has(id)).map((id) => summary(games.get(id)))
  const systems = [...new Set(sorted.flatMap((g) => g.systems))]
  const latest = sorted
    .filter((g) => g.date && g.art && g.projects.includes('ports'))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6)
  const overview = {
    snapshot: updated ? updated.slice(0, 10) : '2026-12-29',
    features: pinned(['silk', 'botw', 'stardew']).map((g) => ({
      ...g,
      link: games.get(g.id).options[0].target,
    })),
    highlights: pinned(preferred).slice(0, 5),
    latest: latest.map(summary),
    systems,
    projects,
    total: games.size,
    authorGames: sorted.filter((g) => g.hasAuthors).length,
    videoOnly: sorted.filter((g) => g.videoOnly).length,
    variants: sorted.reduce((n, g) => n + g.count, 0),
  }
  const library = (params, saved) => queryLibrary(sorted, ids, params, saved)
  return { games, projects, overview, library, manageGames, sorted, ids }
}
export const { games, projects, overview, library } = createCatalog()
