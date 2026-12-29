import { createServer } from 'node:http'
import { mkdirSync, existsSync, createReadStream, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { monitor } from './monitor.mjs'
import { canonical } from './editions.mjs'
import { adminAPI } from './admin.mjs'
import { coverDir, readYoudian } from './youdian.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const dir = path.resolve(root, 'dist')
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}
function json(res, code, value) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
}
function staticAsset(pathname, req, res, base = dir) {
  const file = path.resolve(base, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)))
  if (
    !file.startsWith(base + path.sep) ||
    !mime[path.extname(file)] ||
    !existsSync(file) ||
    !statSync(file).isFile()
  )
    return json(res, 404, { error: '页面不存在' })
  const stat = statSync(file)
  const etag = '"' + stat.size + '-' + Math.round(stat.mtimeMs) + '"'
  res.setHeader(
    'Cache-Control',
    base !== dir
      ? 'private, no-cache'
      : pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
  )
  res.setHeader('ETag', etag)
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304)
    return res.end()
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)], 'Content-Length': stat.size })
  if (req.method === 'HEAD') return res.end()
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
}
export function init({
  dbFile,
  dev,
  syncFile,
  syncClient,
  artworkDir = coverDir,
  schedule = false,
  adminKey = process.env.DUOPLAY_ADMIN_KEY,
} = {}) {
  const privateDb = !!dbFile
  if (!dbFile) {
    mkdirSync(path.join(root, '.local'), { recursive: true })
    dbFile = path.join(root, '.local/favorites.sqlite')
  }
  const db = new DatabaseSync(dbFile)
  const artwork = readYoudian(artworkDir)
  const tracker = monitor(syncFile || (privateDb ? ':memory:' : path.join(root, '.local/monitor.sqlite')), {
    client: syncClient,
    artwork,
  })
  db.exec(
    'CREATE TABLE IF NOT EXISTS favorites (viewer TEXT NOT NULL, game TEXT NOT NULL, PRIMARY KEY(viewer,game))',
  )
  const read = db.prepare('SELECT game FROM favorites WHERE viewer=?')
  const save = db.prepare('INSERT OR IGNORE INTO favorites(viewer,game) VALUES (?,?)')
  const remove = db.prepare('DELETE FROM favorites WHERE viewer=? AND game=?')
  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://127.0.0.1')
      if (!pathname.startsWith('/api/')) {
        if (dev) return dev.middlewares(req, res)
        if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: '请求方式不支持' })
        return staticAsset(pathname, req, res)
      }
      if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) {
        return adminAPI(req, res, pathname, tracker, json, adminKey).catch((e) => {
          if (!e.status) console.error(e)
          json(res, e.status || 500, { error: e.status ? e.message : '后台操作失败' })
        })
      }
      const { games, overview, library } = tracker.catalog
      if (pathname.startsWith('/api/youdian/')) {
        if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: '请求方式不支持' })
        const id = pathname.slice('/api/youdian/'.length).split('_')[0]
        const work = games.get(canonical(id))
        if (
          artwork.get(id)?.art !== pathname ||
          !work ||
          (work.art !== pathname && !work.options.some((o) => o.art === pathname))
        )
          return json(res, 404, { error: '封面不存在' })
        return staticAsset(pathname.slice('/api/youdian'.length), req, res, path.resolve(artworkDir))
      }
      const videoList = () =>
        tracker.bili.publicPosts().map((v) => ({
          ...v,
          gameTitles: v.games.map((id) => games.get(id)?.title || id),
          projectTitles: v.projects.map((id) => overview.projects.find((p) => p.id === id)?.name || id),
        }))
      if (pathname === '/api/videos' && req.method === 'GET') {
        const game = searchParams.get('game'),
          project = searchParams.get('project'),
          mid = searchParams.get('mid')
        const rows = videoList().filter(
          (v) =>
            (!game || v.games.includes(canonical(game))) &&
            (!project || v.projects.includes(project)) &&
            (!mid || v.mid === mid),
        )
        return json(res, 200, { total: rows.length, items: rows })
      }
      const history = pathname.match(/^\/api\/games\/([a-z0-9-]+)\/history$/)
      if (req.method === 'GET' && history) {
        const game = games.get(canonical(history[1]))
        const requested = Number(searchParams.get('option') || 0)
        const ix =
          game && game.id !== history[1]
            ? game.options.flatMap((o, i) => (o.workId === history[1] ? [i] : []))[requested]
            : requested
        const result = game && Number.isSafeInteger(ix) && tracker.history(game, ix, searchParams)
        return result ? json(res, 200, result) : json(res, 404, { error: '没有这个适配方案' })
      }
      let viewer = req.headers.cookie?.match(/(?:^|;\s*)duoplay=([0-9a-f-]{36})(?:;|$)/)?.[1]
      if (!viewer) {
        viewer = randomUUID()
        res.setHeader(
          'Set-Cookie',
          'duoplay=' + viewer + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=31536000',
        )
      }
      const saved = () =>
        new Set(
          read
            .all(viewer)
            .map((x) => canonical(x.game))
            .filter((id) => games.has(id)),
        )
      if (pathname === '/api/overview' && req.method === 'GET')
        return json(res, 200, { ...overview, videos: videoList(), saved: [...saved()] })
      if (pathname === '/api/games' && req.method === 'GET')
        return json(res, 200, library(searchParams, saved()))
      const match = pathname.match(/^\/api\/(games|saved)\/([a-z0-9-]+)$/)
      if (!match || !games.has(canonical(match[2]))) return json(res, 404, { error: '未找到对应的游戏' })
      const type = match[1],
        id = canonical(match[2])
      if (type === 'games' && req.method === 'GET')
        return json(res, 200, { ...games.get(id), videos: videoList().filter((x) => x.games.includes(id)) })
      if (type === 'saved' && ['PUT', 'DELETE'].includes(req.method)) {
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
          return json(res, 403, { error: '非本站请求' })
        if (req.method === 'PUT') save.run(viewer, id)
        else for (const row of read.all(viewer)) if (canonical(row.game) === id) remove.run(viewer, row.game)
        return json(res, 200, { saved: [...saved()] })
      }
      return json(res, 405, { error: '请求方式不支持' })
    } catch (e) {
      if (e instanceof URIError || e instanceof TypeError) return json(res, 400, { error: '无效的请求地址' })
      console.error(e)
      json(res, 500, { error: '服务暂时不可用' })
    }
  })
  server.on('close', () => {
    db.close()
    tracker.close()
  })
  if (schedule) server.once('listening', () => tracker.schedule())
  return server
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3760)
  const dev = process.argv.includes('--dev')
    ? await (
        await import('vite')
      ).createServer({ server: { middlewareMode: true, hmr: { port: port + 1 } }, root })
    : null
  if (!dev && !existsSync(path.join(dir, 'index.html'))) throw Error('请先运行 npm run build')
  const server = init({ dev, schedule: true })
  server.listen(port, '127.0.0.1', () => console.log('DuoPlay  http://127.0.0.1:' + port))
  process.on('SIGTERM', () => server.close())
}
