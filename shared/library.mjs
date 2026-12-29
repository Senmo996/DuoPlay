// Keep server and static preview filtering identical.
export const originalKey = (s) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s“”‘’!':：·/.,_\-]+/g, '')
export const clean = (s) =>
  originalKey(s.normalize('NFKC'))
    .replace(/(?:精灵宝可梦|口袋妖怪|神奇宝贝)/g, '宝可梦')
    .replace(/马里奥/g, '马力欧')
    .replace(/火焰纹章/g, '火焰之纹章')
    .replace(/瓦里奥/g, '瓦力欧')
    .replace(/密特罗德/g, '银河战士')

export function summary(game) {
  const { options, ...base } = game
  return base
}

export function queryLibrary(sorted, ids, params, saved) {
  const terms = (params.get('q') || '').slice(0, 100).trim().split(/\s+/).map(clean)
  const project = params.get('project'),
    sys = params.get('system')
  const fav = params.get('saved') === '1'
  const fromYoudian = params.get('art') === 'youdian'
  const sort = params.get('sort')
  let rows = sorted.filter(
    (g) =>
      (!fav || saved.has(g.id)) &&
      (!fromYoudian || !!g.artSource) &&
      (!sys || g.systems.includes(sys)) &&
      (!project ||
        (project === 'bili-only'
          ? g.videoOnly
          : g.options.some(
              (o) => (!sys || o.platform === sys) && (project === 'bilibili' ? o.mid : o.project === project),
            ))) &&
      terms.every((t) => ids.get(g.id).includes(t)),
  )
  // A named game takes precedence over a mention in a multi-game release or a version number.
  const titleQuery = clean(terms.join(''))
  if (titleQuery.length >= 2) {
    const titles = rows.filter((g) =>
      [g.title, g.english, g.originalTitle, ...g.otherTitles].some((name) =>
        clean(name).includes(titleQuery),
      ),
    )
    const exact = titles.filter((g) =>
      [g.title, g.english, g.originalTitle, ...g.otherTitles].some((name) => clean(name) === titleQuery),
    )
    if (exact.length) rows = exact
    else if (titles.length) rows = titles
  }
  if (sort === 'new') rows.sort((a, b) => b.date.localeCompare(a.date))
  if (sort === 'count') rows.sort((a, b) => b.count - a.count)
  if (sort === 'name') rows.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'))
  const limit = Math.min(60, Math.max(1, parseInt(params.get('limit')) || 24))
  const page = Math.min(
    Math.max(1, Math.ceil(rows.length / limit)),
    Math.max(1, parseInt(params.get('page')) || 1),
  )
  const items = rows.slice((page - 1) * limit, page * limit).map((game) => {
    const entry = summary(game)
    const chosen =
      (project || sys) &&
      game.options.find(
        (o) =>
          (!sys || o.platform === sys) &&
          (!project || project === 'bili-only' || (project === 'bilibili' ? o.mid : o.project === project)),
      )
    if (chosen) {
      if (chosen.art) Object.assign(entry, { art: chosen.art, artSource: chosen.artSource })
      entry.system = chosen.platform
      entry.kind = game.videoOnly ? 'B 站独有' : chosen.kind
      entry.subtitle = chosen.name.split(' · ')[0]
    }
    return entry
  })
  return { total: rows.length, page, limit, items }
}
