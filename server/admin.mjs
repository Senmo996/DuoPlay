import { timingSafeEqual } from 'node:crypto'

function local(req) {
  const origin = 'http://' + req.headers.host
  return (
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(origin) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    !req.headers['x-forwarded-for'] &&
    !req.headers.forwarded &&
    (!req.headers.origin || req.headers.origin === origin) &&
    (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin') &&
    req.headers['x-duoplay-admin'] === '1'
  )
}

export async function adminAPI(req, res, path, monitor, json, key) {
  if (!local(req)) return json(res, 403, { error: '仅限本机同源管理页面访问' })
  if (key) {
    const provided = Buffer.from(req.headers.authorization || '')
    const expected = Buffer.from('Bearer ' + key)
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected))
      return json(res, 401, { error: '请输入管理密钥' })
  }
  if (path === '/api/admin' && req.method === 'GET') return json(res, 200, monitor.snapshot())
  if (req.method !== 'POST') return json(res, 405, { error: '不支持的请求方式' })
  let size = 0
  const chunks = []
  for await (const buf of req) {
    size += buf.length
    if (size > 8192) return json(res, 413, { error: '请求内容过长' })
    chunks.push(buf)
  }
  let input
  try {
    input = JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    return json(res, 400, { error: '需要 JSON 数据' })
  }
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return json(res, 400, { error: '无效的请求参数' })
  switch (path) {
    case '/api/admin/discovery/run':
      monitor.finder.run()
      return json(res, 202, { success: true })
    case '/api/admin/discovery/config':
      monitor.finder.configure(input)
      break
    case '/api/admin/discovery/review':
      monitor.finder.review(input)
      break
    case '/api/admin/bili/check':
      if (monitor.finder.running) return json(res, 409, { error: '全站搜索进行中，请稍后再试' })
      monitor.bili.run()
      return json(res, 202, { success: true })
    case '/api/admin/bili/submit':
      return json(res, 200, await monitor.bili.submit(input.bv))
    case '/api/admin/bili/save':
      monitor.bili.save(input)
      break
    case '/api/admin/bili/config':
      monitor.bili.configure(input)
      break
    case '/api/admin/sync': {
      const { job } = monitor.run(
        input.id || '',
        input.id ? '单独检查' : '手动采集',
        input.id ? false : 'recent',
      )
      return json(res, 202, { job })
    }
    case '/api/admin/source':
      monitor.source(input.id, input.enabled)
      break
    case '/api/admin/settings':
      monitor.configure(input)
      break
    case '/api/admin/edit':
      monitor.edit(input)
      break
    case '/api/admin/review':
      if (!Number.isSafeInteger(input.id)) return json(res, 400, { error: '无效的变更编号' })
      monitor.decision(input.id, input.action)
      break
    default:
      return json(res, 404, { error: '管理操作不存在' })
  }
  return json(res, 200, { success: true })
}
