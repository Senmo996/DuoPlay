import { queryLibrary } from '../shared/library.mjs'

const savedKey = 'duoplay-pages-saved-v1'
const pending = new Map()
function load(file) {
  if (!pending.has(file)) {
    const req = fetch(new URL(file, document.baseURI))
      .then((res) => {
        if (!res.ok) throw new Error('快照读取失败')
        return res.json()
      })
      .catch((e) => {
        pending.delete(file)
        throw e
      })
    pending.set(file, req)
  }
  return pending.get(file)
}
function storedIds(games) {
  try {
    const values = JSON.parse(localStorage.getItem(savedKey) || '[]')
    return new Set(values.filter((id) => games.has(id)))
  } catch {
    return new Set()
  }
}
let library
export async function previewRequest(path, options = {}) {
  const [route, query] = path.split('?')
  const params = new URLSearchParams(query)
  const { games, overview, search, redirects } = await load('catalog.json')
  options.signal?.throwIfAborted()
  library ??= { byId: new Map(games.map((g) => [g.id, g])), index: new Map(Object.entries(search)) }
  const saved = storedIds(library.byId)
  if (route === 'overview') return { ...overview, saved: [...saved] }
  if (route === 'games') return queryLibrary(games, library.index, params, saved)
  const match = /^(saved|games)\/([a-z0-9-]+)(\/history)?$/.exec(route)
  if (!match) throw new Error('预览版未提供该功能')
  const [, kind, requested, history] = match
  const id = Object.hasOwn(redirects, requested) ? redirects[requested] : requested
  const game = library.byId.get(id)
  if (!game) throw new Error('未收录此游戏')
  if (kind === 'saved') {
    if (options.method === 'PUT') saved.add(id)
    else if (options.method === 'DELETE') saved.delete(id)
    else throw new Error('请求方式不支持')
    localStorage.setItem(savedKey, JSON.stringify([...saved]))
    return { saved: [...saved] }
  }
  if (history) {
    const { entries, timelines } = await load('history.json')
    const option = Number(params.get('option') || 0)
    const record = timelines[id]?.[option]
    if (!Number.isSafeInteger(option) || !record) throw new Error('没有此版本')
    const offset = Math.max(0, Number.parseInt(params.get('offset')) || 0)
    const limit = 8
    const scope =
      params.get('scope') === 'project' ||
      (!params.has('scope') && !record.game.length && record.project.length)
        ? 'project'
        : 'game'
    return {
      scope,
      offset,
      limit,
      game: record.game.length,
      project: record.project.length,
      items: record[scope].slice(offset, offset + limit).map((key) => entries[key]),
    }
  }
  return { ...game, videos: overview.videos.filter((v) => v.games.includes(id)) }
}
