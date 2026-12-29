import { setTimeout as pause } from 'node:timers/promises'

const bvidPattern = /^BV[0-9A-Za-z]{10}$/
const home = 'https://www.bilibili.com'
export const videoUrl = (bv) => home + '/video/' + bv + '/'
export const categories = ['发布更新', '实机演示', '汉化适配', '使用教程']
export const publicError = (message, status = 400) => Object.assign(new Error(message), { status })

export function parseBvid(input) {
  const value = String(input ?? '').trim()
  if (bvidPattern.test(value)) return value
  try {
    const url = new URL(value)
    if (
      ['www.bilibili.com', 'bilibili.com', 'm.bilibili.com'].includes(url.hostname) &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password
    ) {
      const bv = url.pathname.match(/^\/video\/(BV[0-9A-Za-z]{10})\/?$/)?.[1]
      if (bv) return bv
    }
  } catch {}
  throw publicError('请输入 BV 号或 bilibili.com/video/ 下的完整视频链接。')
}
function decode(s) {
  return s
    ?.replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}
export function candidates(html) {
  const rows = new Map()
  for (const segment of html.split(/class="bili-video-card(?: [^"]*)?"/).slice(1)) {
    const bv = segment.match(/\/video\/(BV[0-9A-Za-z]{10})\//)?.[1]
    const title = decode(segment.match(/<h3 [^>]*?title="([^"]+)"/)?.[1])
    const author = decode(segment.match(/class="bili-video-card__info--author"[^>]*>([^<]+)</)?.[1])
    const mid = segment.match(/space\.bilibili\.com\/(\d+)/)?.[1]
    if (bv && title && mid && author) rows.set(bv, { bv, title, mid, author })
  }
  if (!rows.size && !/没有找到|未找到|暂无搜索结果|没找到相关/.test(html))
    throw publicError('B 站未返回可读的搜索结果', 502)
  return [...rows.values()]
}
export function safeCover(value) {
  try {
    const url = new URL(value)
    if (
      /^i[0-9]+\.hdslb\.com$/.test(url.host) &&
      url.pathname.startsWith('/bfs/') &&
      !url.username &&
      !url.password &&
      /^https?:$/.test(url.protocol)
    )
      return 'https://' + url.host + url.pathname
  } catch {}
  return ''
}
export function parsePage(html, bv) {
  const state = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{.*?\});\s*\(function/s)?.[1]
  let data
  try {
    data = JSON.parse(state).videoData
  } catch {}
  if (
    !data ||
    data.bvid !== bv ||
    !bvidPattern.test(bv) ||
    !data.title ||
    !data.owner?.name ||
    !/^\d+$/.test(String(data.owner.mid)) ||
    !(data.pubdate > 0)
  )
    throw publicError('视频信息不完整，未写入。请确认是公开稿件。', 422)
  return {
    bv,
    mid: String(data.owner.mid),
    author: data.owner.name.slice(0, 90),
    title: data.title.slice(0, 220),
    time: new Date(data.pubdate * 1000).toISOString(),
    seconds: Number(data.duration) || 0,
    cover: safeCover(data.pic),
  }
}
export async function publicPage(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'DuoPlay/0.2 (local video catalog; public metadata only)' },
    redirect: 'error',
    signal: AbortSignal.timeout(13000),
  })
  if (!r.ok) {
    await r.body?.cancel()
    throw publicError('B 站返回 HTTP ' + r.status, 502)
  }
  let size = 0
  const buf = []
  for await (const chunk of r.body) {
    size += chunk.length
    if (size > 5 * 1024 * 1024) throw publicError('B 站页面超出读取上限', 502)
    buf.push(chunk)
  }
  return Buffer.concat(buf).toString('utf8')
}
export function biliClient(read = publicPage) {
  let last = 0
  async function page(u) {
    await pause(Math.max(0, 1900 - (Date.now() - last)))
    last = Date.now()
    try {
      return await read(u)
    } catch (e) {
      if (e.status) throw e
      throw publicError('B 站公开页面暂时不可用，请稍后重试。', 502)
    }
  }
  return {
    async search(word) {
      return candidates(await page('https://search.bilibili.com/all?keyword=' + encodeURIComponent(word)))
    },
    async video(input) {
      const bv = parseBvid(input)
      return parsePage(await page(videoUrl(bv)), bv)
    },
  }
}
