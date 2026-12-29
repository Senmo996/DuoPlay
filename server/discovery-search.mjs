import { setTimeout as wait } from 'node:timers/promises'
import { gh, tagUrl } from './github.mjs'
import { videoUrl, parseBvid } from './bilibili.mjs'

export const defaults = {
  enabled: true,
  github: true,
  bilibili: true,
  days: 30,
  githubWords: [
    '"dual-screen" "AYN Thor"',
    '"dual screen" "Android" game',
    '"Retroid Pocket Duo" game',
    '双屏 安卓 游戏',
    '双屏 移植',
    '"dual-screen" "recomp"',
    '"dual-screen" handheld',
    '"second screen" "AYN Thor"',
    '"dual-screen" "Android" port',
    '双屏 掌机',
    '"dual-screen" companion',
    '"dual screen" "RG DS"',
  ],
  biliWords: [
    '掌机 双屏汉化',
    '双屏重编译',
    '双屏掌机模式',
    '双屏安卓 移植',
    '自制下屏插件',
    '安卓双屏移植版',
    '双屏游戏 适配',
    '双屏版 移植',
    '双屏改造游戏',
    '双屏移植发布',
    '下屏伴侣 双屏掌机',
    '游戏双屏联动',
    '双屏版 汉化',
    '掌机自制双屏游戏',
    '下屏模组',
    '双屏游戏 发布',
    '双屏掌机 适配版',
    '双屏掌机 原生移植',
  ],
}

const compact = (s) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
export const validRepo = (s) =>
  typeof s === 'string' &&
  /^[A-Za-z\d][A-Za-z\d-]{0,38}\/[A-Za-z\d_.-]{1,100}$/.test(s) &&
  !['.', '..'].includes(s.split('/')[1])
export function repoOf(link) {
  try {
    const u = new URL(link)
    const repo = u.pathname.split('/').slice(1, 3).join('/')
    return u.origin === 'https://github.com' && validRepo(repo) ? repo.toLowerCase() : ''
  } catch {
    return ''
  }
}

const exclude =
  /\byoutube client\b|bottom-screen tools|screens and controls|GameCube on the main display|ES-DE Companion|游戏库|(^|\b)frontend|\b(awesome|wallpapers?|catalogue|portfolio|screensavers?|clock|podcast|midi|keyboard|launcher|frontends?|scraper|firmware|wallpaper|agent.guide|ai.agent|compilation|benchmark|resource list|fan control|game library|media player|sampler|screen mirroring)\b|collection of|list of (?:apps|games|ports)|(?:theme|skin) for|dual.screen.games.and.apps|boot animation|theme pack|模拟器合集|视频播放器|壁纸|前端|启动器|监控工具|视频客户端|输入法|翻译器|项目合集|双屏浏览器|音乐播放|开箱|电脑桌面/i
const two =
  /dual[\s_-]?(?:screens?|display)|second[\s_-]?screen|two[\s_-]?screens|bottom[\s_-]?screen|twin[\s_-]?screen|双屏|下屏|副屏|雙屏|下螢幕|双显|doble pantalla|dos pantallas/i
const consoleSignal =
  /android|ayn[\s_-]?thor|retroid|pocket duo|rg[\s_-]?d{1,2}s|anbernic|handheld|ayaneo|安卓|掌机|掌機|索尔|索爾/i
const incompatible =
  /armada\s?os|linux.only|windows.only|^.{0,70}\bfor (?:the )?(?:real |new )?(?:nintendo )?(?:3ds|nds)\b/i
const port =
  /\bport(?:ed|s|ing)?\b|recompil|recomp\b|decomp|rewrit|remake|native\b|移植|重编译|重製|重制|原生|直装/i
const feature =
  /companion|mod\b|modification|live\s+(?:map|data)|inventory|touch[- ]?(?:map|screen|menu)|minimap|heads.up display|\bhud\b|地图|交互|触控|模组|适配|改造|联动|双屏版|面板|下屏助手/i
const playable =
  /\b(?:games?|rpg|roguelike|play|emulator|rom|unofficial|map|apk|steam|hud|[36]4|unity|ps[1234]|n64|nes|gba|snes|gamecube)\b|游戏|遊戲|模拟器|双屏移植/i
export function rateRepo(r) {
  if (!validRepo(r.full_name) || r.private || r.archived || r.disabled || !r.id) return null
  const name = r.full_name.split('/')[1].replace(/[-_]/g, ' ')
  const summary = String(r.description || '').slice(0, 560)
  const line = name + ' ' + summary + ' ' + (r.topics || []).join(' ')
  if (/\b(BananaOS|ArmadaOS|Linux only)\b/i.test(line) && !/android|安卓/i.test(line)) return null
  if (
    !two.test(line) ||
    !consoleSignal.test(line) ||
    exclude.test(line) ||
    (!/android|安卓/i.test(line) && incompatible.test(line))
  )
    return null
  if (
    /\b(?:ime|mouse emu|system controls|game launcher|controller mapper|steam launcher|launchers|touchpad|emulator front[ -]?end|screen translation)\b|模拟器前端|热键管理|按键映射/i.test(
      line,
    )
  )
    return null
  if (
    (/\bemulator\b|模拟器/i.test(line) || /companion apps that open|launcher for/i.test(line)) &&
    !/live map|companion pack|game.s own|inventory|per.game|game.s map|专属面板|游戏地图|背包/.test(line)
  )
    return null
  if (!port.test(line) && !feature.test(line) && !playable.test(line)) return null
  if (
    /(?:setup|collection|scripts?|themes?|toolbox|platformer engine|utility|toolkit|previewer|web browser|battery|reader|game manager|universal controller|hardware|日历|教程|桌面工具|资源整理)/i.test(
      line,
    ) &&
    !/(?:recompil|原生移植|native port|source port|game port)/i.test(line)
  )
    return null
  const reasons = ['双屏特征']
  if (port.test(line)) reasons.push('移植或重编译')
  if (feature.test(line)) reasons.push('副屏交互')
  if (/android|安卓/i.test(line)) reasons.push('安卓')
  const score =
    3 +
    Number(port.test(line)) * 3 +
    Number(feature.test(line)) * 2 +
    Number(playable.test(line)) +
    Number(/android|安卓/i.test(line)) * 2 -
    Number(!!r.fork)
  return {
    repo: r.full_name,
    key: 'gh:' + r.id,
    provider: 'github',
    author: r.full_name.split('/')[0],
    url: gh(r.full_name),
    description: summary,
    title: r.full_name.split('/')[1],
    stars: Number(r.stargazers_count) || 0,
    created: r.created_at,
    pushed: r.pushed_at,
    fork: !!r.fork,
    reasons,
    score,
  }
}

export function rateVideo(title) {
  if (
    !two.test(title) ||
    /ES-DE|评测|开箱|选购|手机壳|双屏手机|双人|分屏|外接显示|屏幕支架|显示器|车机|华为|双屏电脑|笔记本|多屏|桌搭|直播伴侣|系统安装|装机|安卓平板|折叠屏|模拟器合集|整合包|游戏包|掌机推荐|模拟器设置|平台对比|游戏前端|SteamOS|色差|校色|看剧|网盘|工具箱|套装|掌机周报|抽奖|教程|选哪|怎么买|电脑改造|插件安装|双屏TV|游戏机测|壁纸|主机评|启动器|浏览器|模拟器配置|新品首发|平替|电视|摄影|多任务|维修|串流设置|折叠手机|车载|手机改|壁纸/i.test(
      title,
    )
  )
    return null
  const launch =
    /我做|自己做|我给|自制|发布|首发|自己写|我把|更新|上架|汉化|直装|开源|重编译|移植|实装|开发|新作|改造|重制|版本|移植版|安卓.*版|自己开发|专属|適配|雙屏版|双屏掌机模式|双屏联动/.test(
      title,
    )
  const signal =
    /双屏版|下屏|双屏移植|双屏模组|双屏助手|GBA|PPSSPP|Eden Duo|自制游戏|双屏游戏|移植|双屏掌机模式|双屏掌机适配|双屏改造|重编译|双屏联动|雙屏版/i.test(
      title,
    )
  if (!launch || !signal) return null
  const titleGame = /《[^》]{1,60}》|【[^】]{1,40}】|[A-Za-z]{2,}\s?\d/.test(title)
  const reasons = ['双屏线索']
  if (/我给|自制|我把|发布|更新|开源|汉化/.test(title)) reasons.push('作者发布线索')
  if (port.test(title)) reasons.push('移植或重编译')
  return { score: 4 + Number(titleGame) * 2 + Number(port.test(title)) * 2 + reasons.length, reasons }
}

export function videoInfo(meta, word, firstAuthor) {
  const tags = rateVideo(meta.title)
  if (!tags) return null
  if (firstAuthor) tags.reasons.push('库外 UP 主')
  return {
    key: 'bv:' + parseBvid(meta.bv),
    provider: 'bilibili',
    bv: meta.bv,
    author: meta.author,
    uid: meta.mid,
    title: meta.title,
    url: videoUrl(meta.bv),
    cover: meta.cover,
    at: meta.time,
    word,
    ...tags,
  }
}

export function proposedTitle(candidate) {
  const desc = candidate.description || ''
  const extracted = [
    candidate.title.match(/《([^》]{2,72})》/)?.[1],
    candidate.title.match(/^(.{2,35}?)(?:安卓(?:版|移植)|双屏(?:版|移植))[,，！ ！]/)?.[1],
    desc.match(/^play(?: your own (?:steam )?copy of)? (.{2,68}?) on android\b/i)?.[1],
    desc.match(
      /^(.{2,54}?) (?:on the AYN Thor|as a native Android|recompiled (?:to|for)|dual.screen android port)\b/i,
    )?.[1],
    desc.match(/(?:companion|native port) for (.{2,62}?) (?:on|in) (?:the |a |dual)/i)?.[1],
  ].find(
    (v) =>
      v &&
      !/^(?:your |a |the (?:game|app)|an |second.screen|dual.screen|ayn |rg[ -]?dd?s|android |retroid |handheld|native )|[。!?]/i.test(
        v,
      ),
  )
  return (
    extracted
      ?.replace(/\s*\((US|EU|JP|USA) v[\d.]+\)$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || ''
  )
}
export function suggestedGame(candidate, items) {
  const name = compact(proposedTitle(candidate) || candidate.title)
  const desc = compact((candidate.description || '').slice(0, 260) + ' ' + (candidate.tag || ''))
  const ranked = []
  for (const game of items) {
    let best = 0
    for (const s of new Set([
      game.title,
      game.english,
      game.original,
      ...(game.otherTitles || []),
      game.english?.startsWith('The Binding of Isaac:') ? 'The Binding of Isaac' : '',
    ])) {
      if (!s) continue
      const term = compact(s)
      if (term.length < 3 || (term.length < 5 && /^[a-z0-9]+$/.test(term))) continue
      if (name.includes(term)) best = Math.max(best, 250 + term.length)
      else if (desc.includes(term)) best = Math.max(best, 245 + term.length)
    }
    if (best) ranked.push([best, game.id])
  }
  return ranked.sort((a, b) => b[0] - a[0])[0]?.[1] || ''
}
const unescape = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
export function parseFeed(repo, text) {
  if (!validRepo(repo) || !text.includes('<feed')) throw Error('发布订阅格式异常')
  const items = []
  for (const match of text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = match[1],
      href = entry.match(/<link\b[^>]*\bhref="([^"]+)"/)?.[1]
    const root = gh(repo) + '/releases/tag/'
    if (!href || !href.toLowerCase().startsWith(root.toLowerCase())) continue
    const tag = decodeURIComponent(unescape(href.slice(root.length)))
    const date = entry.match(/<(?:published|updated)>([^<]+)</)?.[1]
    if (
      !tag ||
      !Number.isFinite(Date.parse(date)) ||
      !/^[-+A-Za-z0-9_.]{1,130}$/.test(tag) ||
      tag === '..' ||
      tag === '.'
    )
      continue
    const title = unescape(entry.match(/<title[^>]*>([^<]*)<\/title>/)?.[1] || tag).slice(0, 230)
    const note = unescape(entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] || '')
      .replace(/<[^>]{1,500}>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 12000)
    items.push({
      tag,
      at: new Date(date).toISOString(),
      title,
      note,
      url: tagUrl(repo, tag),
      pre: /\b(pre-?release|nightly|alpha|beta|preview|test|rc\d*)\b|测试版|预发布/i.test(tag + ' ' + title),
      assets: [],
      feed: true,
    })
  }
  return items.sort((a, b) => b.at.localeCompare(a.at))
}

export function searchClient({
  fetcher = fetch,
  token = process.env.DUOPLAY_GITHUB_TOKEN || process.env.GITHUB_TOKEN,
} = {}) {
  let nextSearch = 0,
    limited = 0
  async function get(url, api) {
    const headers = { 'User-Agent': 'DuoPlay-Discovery/1.0' }
    if (api) {
      if (limited > Date.now()) throw Error('GitHub 搜索额度尚未恢复')
      await wait(Math.max(0, nextSearch - Date.now()))
      nextSearch = Date.now() + 1200
      headers.Accept = 'application/vnd.github+json'
      if (token) headers.Authorization = 'Bearer ' + token
    }
    const r = await fetcher(url, { headers, signal: AbortSignal.timeout(15000), redirect: 'error' })
    if (!r.ok) {
      await r.body?.cancel()
      if (api && (r.status === 403 || r.status === 429))
        limited = Math.max(Date.now() + 60000, Number(r.headers.get('x-ratelimit-reset')) * 1000)
      throw Error('GitHub HTTP ' + r.status)
    }
    let len = 0
    const raw = []
    for await (const data of r.body) {
      len += data.byteLength
      if (len > 6 * 1024 * 1024) throw Error('GitHub 响应过大')
      raw.push(data)
    }
    return Buffer.concat(raw).toString('utf8')
  }
  return {
    async search(word, since, page = 1) {
      const q = word + ' pushed:>=' + since + ' archived:false is:public fork:true'
      const params = new URLSearchParams({
        q,
        sort: 'updated',
        order: 'desc',
        per_page: '100',
        page: String(page),
      })
      const data = JSON.parse(await get('https://api.github.com/search/repositories?' + params, true))
      if (!Array.isArray(data.items)) throw Error('仓库列表不可用')
      return { items: data.items, total: data.total_count, partial: !!data.incomplete_results }
    },
    async feed(repo) {
      if (!validRepo(repo)) throw Error('仓库名称无效')
      await wait(700)
      return parseFeed(repo, await get(gh(repo) + '/releases.atom', false))
    },
  }
}
