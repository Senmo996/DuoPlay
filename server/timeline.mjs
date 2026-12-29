import { lineage, releaseTag, supportKey } from './parsers.mjs'
import { videoUrl } from './bilibili.mjs'

const normalize = (s) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
function mention(entry, title) {
  const key = normalize(title)
  if (key.length < 5) return false
  const body = ' ' + normalize(entry.title + ' ' + entry.note) + ' '
  return body.includes(' ' + key + ' ')
}
const asEntry = ({ title, tag, at, note, url, pre }, scope) => ({ title, tag, at, note, url, pre, scope })
function family(rel, option) {
  const primary = releaseTag(option.target)
  return primary && lineage(primary) === lineage(rel.tag)
}

// Multi-game repos have different boundaries: a release can describe a single
// plugin, an entire emulator, or one batch of independently versioned packs.
export function gameHistory(game, ix, read, params, changes) {
  const o = game.options[ix]
  if (!o) return null
  const related = [],
    common = []
  for (const v of o.videos || []) {
    related.push({
      at: v.time,
      tag: v.version ? 'v' + v.version : '作者动态',
      title: v.topic,
      note: v.summary,
      url: videoUrl(v.bv),
      pre: false,
      bv: v.bv,
      scope: 'B 站 · ' + o.author,
    })
  }
  const shared = o.channel ? read(o.channel) : []
  const isPort = o.project === 'ports' || o.project === 'bilibili'
  if (isPort) related.push(...shared.map((x) => asEntry(x, '单款移植')))
  else if (o.project === 'droid') {
    related.push(
      ...shared.filter((x) => family(x, o) || mention(x, o.original)).map((x) => asEntry(x, '游戏插件')),
    )
    related.push(...read('pkg:' + o.ref).map((x) => asEntry(x, '适配包代码提交')))
  } else {
    if (o.project === 'eden') {
      const releases = read('eden-list').filter((x) => family(x, o))
      related.push(...releases.map((x) => asEntry(x, '游戏插件')))
    }
    if (o.project === 'gba-duo') {
      const id = o.source.split('/').at(-1)
      if (o.source.startsWith('https://github.com/khumam/gba-duo-companions/')) {
        const versions = new Set()
        const rows = read('gba-list').reverse()
        for (const x of rows) {
          for (const asset of x.assets) {
            if (!asset.startsWith(id + '-') || !asset.endsWith('.zip')) continue
            const version = asset.slice(id.length + 1, -4)
            if (!/^\d+\.\d+(?:\.\d+)?(?:[-.]\w+)*$/.test(version) || versions.has(version)) continue
            versions.add(version)
            const lines = x.note
              .split('\n')
              .filter(
                (t) =>
                  mention({ title: '', note: t }, o.original) &&
                  (!/\(\d+\.\d+/.test(t) || t.includes('(' + version + ')')),
              )
              .join('\n')
            related.push({
              ...asEntry(x, '面板包'),
              tag: 'v' + version,
              title: x.title,
              note: lines || '该批次收录了这个面板版本，发布说明没有单独列出本作的变动。',
            })
          }
        }
      }
    }
    for (const x of shared) {
      const named = mention(x, o.original)
      if (named) related.push(asEntry(x, '项目公告提及本作'))
      else
        common.push(
          asEntry(x, o.project === 'eden' || o.project === 'gba-duo' ? '主程序更新' : '项目通用更新'),
        )
    }
  }
  for (const change of changes) {
    if (!change.row || supportKey(change.row) !== o.ref) continue
    if (related.some((r) => r.tag === change.version || r.url === change.row[6])) continue
    related.push({
      at: change.at,
      scope: '收录记录',
      tag: change.version || '适配清单',
      title: change.type === 'game' ? '新增双屏适配' : '适配说明变更',
      note: change.note,
      url: change.url,
      pre: false,
    })
  }
  related.sort((a, b) => b.at.localeCompare(a.at))
  const scope =
    params.get('scope') === 'project' || (!params.has('scope') && !related.length && common.length)
      ? 'project'
      : 'game'
  const entries = scope === 'game' ? related : common
  const offset = Math.max(0, parseInt(params.get('offset')) || 0)
  const limit = 8
  return {
    scope,
    game: related.length,
    project: common.length,
    offset,
    limit,
    items: entries.slice(offset, offset + limit),
  }
}
