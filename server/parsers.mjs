import { gh, profiles } from './github.mjs'

const plain = (t) =>
  String(t ?? '')
    .replace(/<[^>\n]{1,400}>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*\x60]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 580)
const grid = (s) =>
  s
    .split(/\r?\n/)
    .filter((x) => x.trim().startsWith('|'))
    .map((x) =>
      x
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((y) => y.trim()),
    )
const section = (s, r) => s.split(r)[1]?.split(/^## /m)[0] || ''
const normalize = (s) => s.normalize('NFC').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim()
export const group = (id) =>
  ({ 'eden-list': 'eden', 'gba-list': 'gba-duo', 'emulnk-list': 'emulnk' })[id] || id
export const lineage = (tag) => String(tag).replace(/[-_]v?\d+(?:\.\d+){1,4}(?:-[a-z][\w.-]*)?$/i, '')
export const releaseTag = (url) => decodeURIComponent(url.split('/releases/tag/')[1] || '')
export const supportKey = (r) => {
  const [p, system, title, , , guide, target] = r
  if (p === 'gba-duo') return p + '|' + guide
  if (p === 'eden') return p + '|' + lineage(releaseTag(target))
  return p + '|' + (p === 'pixel' ? system + '|' : '') + normalize(title)
}
export function packVersion(row) {
  if (row[0] === 'eden' || row[0] === 'droid') return releaseTag(row[6])
  if (row[0] === 'gba-duo') return row[4].match(/(?:^|\s)v([\w.+\-]+)/)?.[1] || ''
  return ''
}
const systemMap = { NES: 'FC', SNES: 'SFC', Genesis: 'MD', GCN: 'NGC' }
const pixelMap = {
  'Nintendo Entertainment System': 'FC',
  'Game Boy / Game Boy Color': 'GB / GBC',
  'Game Boy Advance': 'GBA',
  PlayStation: 'PS1',
  'PlayStation 2': 'PS2',
}
export function parseManifest(src, text, releases = []) {
  const id = group(src.id)
  const project = profiles.get(id)
  if (!project || !src.file) return []
  const repo = gh(src.repo)
  const result = []
  const add = (
    system,
    title,
    desc = '',
    note = '',
    guide = project.guide,
    target = project.repository + '/releases',
    tags = '',
    at = '',
  ) => {
    title = plain(title)
    if (!system || !title || title.length > 240 || /^(?:game|name|title|[ :-]+)$/i.test(title)) return
    for (const url of [guide, target]) {
      const x = new URL(url)
      if (
        x.origin !== 'https://github.com' ||
        x.username ||
        x.password ||
        !/^\/[\w.-]+\/[\w.-]+/.test(x.pathname)
      )
        throw Error('清单内的项目链接不属于 GitHub')
    }
    result.push([
      id,
      system,
      title,
      plain(desc) || '下屏功能详见项目说明',
      plain(note),
      guide,
      target,
      at,
      plain(tags),
    ])
  }
  switch (id) {
    case 'gbads':
      for (const [name, codes = '', feature] of grid(text)) {
        const keys = Array.from(codes.matchAll(/\x60([A-Z0-9]{4})\x60/g), (x) => x[1])
        if (keys.length && feature) add('GBA', name.split(' (')[0], feature, keys.join(' '))
      }
      break
    case 'psp':
      for (const [n, mod, desc, ver] of grid(section(text, /^## Games with a dual-screen mod\s*$/im))) {
        if (desc && mod !== 'Mod' && !mod.startsWith('-')) add('PSP', n, desc, '项目测试版本 ' + plain(ver))
      }
      break
    case 'dsnes':
      for (const [n, desc] of grid(section(text, /^## Supported games\s*$/im))) {
        if (desc && !desc.startsWith('-'))
          add(
            'SFC',
            { SMRPG: 'Super Mario RPG', SMK: 'Super Mario Kart' }[n] || n,
            desc,
            '以项目列出的地区和版本为准',
          )
      }
      break
    case 'retrods':
      for (const part of text.split(/^## /m).slice(1)) {
        const m = part.match(/\[Rules\]\((docs\/games\/[a-zA-Z0-9_.-]+\.md)\)\s*·\s*([^·\n]+)·([^\n]+)/i)
        if (!m) continue
        const platform = { 'Super Nintendo': 'SFC', PlayStation: 'PS1' }[m[2].trim()] || m[2].trim()
        add(
          platform,
          part.split('\n')[0].split(' (new')[0],
          part
            .split('\n')
            .find((l) => l.startsWith('- '))
            ?.slice(2),
          m[3],
          repo + '/blob/HEAD/' + m[1],
        )
      }
      break
    case 'wii': {
      const discs = new Map(
        grid(section(text, /^### Exact game files for each game\s*$/im)).map((x) => [
          plain(x[0]),
          plain(x[2]),
        ]),
      )
      for (const [n, desc] of grid(section(text, /^## Games\s*$/im))) {
        if (!desc || !n.includes('**')) continue
        const title = n.split('**')[1]
        const code = discs.get(title) || ''
        const platform = /^G/.test(code) ? 'NGC' : /^[RS]/.test(code) ? 'Wii' : 'Wii / NGC'
        add(platform, title, desc, (n.includes('Prerelease') ? '预发布版 ' : '') + code)
      }
      break
    }
    case 'pixel':
      for (const block of text.split('</details>')) {
        const platform = pixelMap[block.match(/<summary><strong>([^<]+)<\/strong>/)?.[1]]
        if (!platform) continue
        for (const [name, ...cols] of grid(block)) {
          if (cols[0] === '✓')
            add(
              platform,
              name,
              ['实时地图', '战斗图鉴', '闪光初始', '背包', '队伍', '徽章']
                .filter((_, i) => cols[i] === '✓')
                .join('、'),
              '需要适配的模拟器核心和游戏版本',
            )
        }
      }
      break
    case 'eden':
      for (const row of grid(section(text, /^## Supported Games\s*$/im))) {
        if (!/^\d+$/.test(row[0])) continue
        const [, title, anchor] = row[1]?.match(/\[([^\]]+)\]\((#[^)]+)\)/) || []
        const href = row[4]?.match(/\((https:\/\/github.com\/[^)]+\/releases\/tag\/[^)]+)\)/)?.[1]
        if (!title || !href || !href.startsWith(repo + '/releases/tag/')) continue
        const rel = releases.find((v) => v.url === href)
        const feat = rel?.note
          .split('\n')
          .filter((x) => x.startsWith('- '))
          .slice(0, 2)
          .join(' ')
        add(
          'Switch',
          title,
          feat || '独立下屏插件，功能详见项目文档',
          '游戏版本 ' + row[3] + ' · ' + row[2],
          repo + anchor,
          href,
          '',
          rel?.at.slice(0, 10),
        )
      }
      break
    case 'gba-duo': {
      const body = JSON.parse(text)
      for (const p of body.companions) {
        if (!p.id || !p.url || !p.games?.length || !p.version) continue
        const titles = [...new Set(p.games.map((g) => g.title))].join(' / ')
        const codes = [...new Set(p.games.map((g) => g.gameCode).filter(Boolean))].join(' ')
        const system = /oracle/.test(p.id)
          ? 'GBC'
          : /mario-land-2/.test(p.id)
            ? 'GB / GBC'
            : /CGB-/.test(codes)
              ? 'GBC'
              : 'GBA'
        const info = p.author + ' · v' + p.version + ' · ' + codes
        add(
          system,
          titles,
          p.pages?.join(' · ') || p.description,
          info,
          p.url,
          project.repository + '/releases',
          p.title + ' ' + p.id,
          releases.find((x) => x.tag === p.tag)?.at.slice(0, 10),
        )
      }
      break
    }
    case 'emulnk':
      for (const g of JSON.parse(text).games) {
        const theme = g.themes?.find((v) => v.type === 'theme')
        if (theme)
          add(
            systemMap[g.console] || g.console,
            g.name,
            theme.description,
            '需使用配套分支 · ' + theme.name,
            repo + '/blob/HEAD/index.json',
            project.repository + '/releases',
            g.profileId,
          )
      }
      break
    case 'droid': {
      for (const r of grid(section(text, /^## Packages\s*$/im))) {
        const folder = r[1]?.match(/\]\((packages\/[A-Za-z0-9_.-]+)\)/)?.[1]
        if (folder)
          add('PC', r[2], r[1].split('<br>')[1], 'DroidDeck 插件', project.guide, project.guide, folder)
      }
      const families = new Set()
      for (const rel of releases) {
        const series = lineage(rel.tag)
        if (families.has(series) || !rel.assets.some((v) => v.endsWith('.ddcompanion'))) continue
        families.add(series)
        const n =
          rel.note.match(/companion for (.*?) in DroidDeck/i)?.[1] ||
          rel.title.replace(/\s+(DS\s+)?v?\d+(\.\d+)+$/i, '')
        const title =
          { 'queens-domain-ds': "Queen's Domain", 'ball-x-pit-ds': 'BALL x PIT', 'megabonk-ds': 'Megabonk' }[
            series
          ] || n
        if (!result.some((x) => normalize(x[2]) === normalize(title)))
          add(
            'PC',
            title,
            rel.note.split('\n').find((x) => x.startsWith('- ')),
            '独立发行包',
            project.guide,
            rel.url,
            '',
            rel.at.slice(0, 10),
          )
      }
      break
    }
  }
  if (!result.length || result.length > 5000) throw Error('未识别到兼容表或条目数异常，已保留原目录')
  return [...new Map(result.map((row) => [supportKey(row), row])).values()]
}
