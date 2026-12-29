import { readFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'

const load = (name) => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url), 'utf8'))
export const seed = { ports: load('ports'), profiles: load('projects'), matches: load('compatibility') }
export const profiles = new Map(seed.profiles.map((p) => [p.id, p]))
const repoOf = (url) => new URL(url).pathname.slice(1).split('/').slice(0, 2).join('/')
export const creatorRepos = [
  {
    id: 'creator-pal3',
    kind: 'creator',
    name: '仙剑三与问情篇 · BaruaBee',
    repo: 'BaruaBee/Pal3.Unity-Duo',
    version: 'duo-builder-v1.6-beta',
    date: '2026-12-24',
  },
  {
    id: 'creator-stardew',
    kind: 'creator',
    name: '星露谷物语 · Blood_roc',
    repo: 'LPF970915/Stardew-Valley-for-RGDSplus',
    version: 'v20261019-01',
    date: '2026-10-19',
  },
  {
    id: 'creator-balatro',
    kind: 'creator',
    name: '小丑牌 · Blood_roc',
    repo: 'LPF970915/Balatro-for-RGDSplus',
    version: 'r4.5',
    date: '2026-09-22',
  },
]
export const sources = [
  ...seed.profiles.map((x) => ({
    id: x.id,
    name: x.name,
    repo: repoOf(x.repository),
    file: {
      gbads: 'wiki/Supported-games.md',
      psp: 'README.md',
      retrods: 'README.md',
      dsnes: 'README.md',
      pixel: 'README.md',
      wii: 'README.md',
      droid: 'README.md',
    }[x.id],
    kind: x.id === 'droid' ? 'bundle' : 'project',
    version: x.version,
  })),
  {
    id: 'eden-list',
    name: 'Eden Duo · 下屏插件',
    repo: 'igawa6/eden-duo-companions',
    file: 'README.md',
    kind: 'bundle',
  },
  {
    id: 'gba-list',
    name: 'GBADuo · 面板库',
    repo: 'khumam/gba-duo-companions',
    file: 'companions.json',
    kind: 'bundle',
  },
  {
    id: 'emulnk-list',
    name: 'EmuLnk · 主题库',
    repo: 'EmuLnk/emulnk-repo',
    file: 'index.json',
    kind: 'bundle',
  },
  ...creatorRepos,
  ...seed.ports.map((p) => ({
    id: 'port-' + p.id,
    name: p.name,
    repo: repoOf(p.repository),
    kind: 'port',
    version: p.version,
  })),
]
export const byId = new Map(sources.map((s) => [s.id, s]))
export const gh = (repo) => 'https://github.com/' + repo
export const tagUrl = (repo, tag) => gh(repo) + '/releases/tag/' + encodeURIComponent(tag)

function textBody(s) {
  // Treat release prose as inert plain text. Discard images, layout and link targets.
  return String(s || '')
    .slice(0, 60000)
    .replace(/\r/g, '')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<\/?(?:br|p|li|h[1-6]|div)\b[^>]*>/gi, '\n')
    .replace(/<[^>\n]{1,500}>/g, '')
    .replace(/!\[[^\]\n]*\]\([^\n)]*\)/g, '')
    .replace(/\[([^\]\n]*)\]\([^\n)]*\)/g, '$1')
    .replace(/\bhttps?:\/\/[^\s)]+/gi, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*#{1,6}\s*/gm, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[\t ]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function releaseRecord(repo, item) {
  if (item.draft || !item.published_at || !item.tag_name) return null
  const tag = String(item.tag_name)
  const assets = (item.assets || []).filter((a) => a.state !== 'deleted').map((a) => a.name)
  return {
    tag,
    title: textBody(item.name || tag).slice(0, 220),
    at: item.published_at,
    pre:
      !!item.prerelease ||
      /(?:^|[-._\d])(alpha|beta|preview|rc|nightly|test|dev|canary)(?:$|[\d.-])/i.test(tag),
    note: textBody(item.body),
    url: tagUrl(repo, tag),
    assets,
  }
}

export function packageLog(repo, list) {
  return list
    .filter((v) => /^[0-9a-f]{40}$/.test(v.sha))
    .map((c) => {
      const note = textBody(c.commit.message)
      return {
        tag: c.sha.slice(0, 9),
        title: note.split('\n')[0],
        note,
        at: c.commit.committer.date,
        pre: false,
        url: gh(repo) + '/commit/' + c.sha,
        assets: [],
      }
    })
}
function pack(data) {
  return gzipSync(JSON.stringify(data))
}
function unpack(bytes) {
  return JSON.parse(gunzipSync(bytes).toString())
}

export function githubClient(
  db,
  { fetcher = fetch, token = process.env.DUOPLAY_GITHUB_TOKEN || process.env.GITHUB_TOKEN } = {},
) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS gh_cache (url TEXT PRIMARY KEY, etag TEXT, stamp INTEGER, data BLOB NOT NULL)',
  )
  const get = db.prepare('SELECT * FROM gh_cache WHERE url=?')
  const put = db.prepare('INSERT OR REPLACE INTO gh_cache VALUES (?,?,?,?)')
  let quotaUntil = 0
  let hits = 0,
    network = 0
  async function request(url, decode, { cached = false } = {}) {
    const old = get.get(url)
    if (
      old &&
      (cached === true || (cached === 'recent' && !token && Date.now() - old.stamp < 55 * 60 * 1000))
    ) {
      hits++
      return unpack(old.data)
    }
    const api = url.startsWith('https://api.github.com/')
    if (api && quotaUntil > Date.now()) throw Error('GitHub 请求额度已用完，稍后重试')
    const headers = { 'User-Agent': 'DuoPlay-Catalog/0.2' }
    if (api) {
      headers.Accept = url.includes('/contents/')
        ? 'application/vnd.github.raw+json'
        : 'application/vnd.github+json'
      if (token) headers.Authorization = 'Bearer ' + token
    }
    if (old?.etag) headers['If-None-Match'] = old.etag
    let problem
    for (let i = 0; i < 2; i++) {
      try {
        network++
        const result = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(18000) })
        if (result.status === 304 && old) {
          db.prepare('UPDATE gh_cache SET stamp=? WHERE url=?').run(Date.now(), url)
          return unpack(old.data)
        }
        if (!result.ok) {
          const status = result.status
          await result.body?.cancel()
          if (status === 429 || (status === 403 && result.headers.get('x-ratelimit-remaining') === '0')) {
            const reset = Number(result.headers.get('x-ratelimit-reset')) * 1000
            quotaUntil =
              reset > Date.now() ? reset : Date.now() + 1000 * Number(result.headers.get('retry-after') || 60)
            throw Object.assign(Error('GitHub 请求频率受限，将在下次检查时重试'), { stop: true })
          }
          throw Object.assign(Error('GitHub 返回 HTTP ' + status), { stop: status < 500 })
        }
        let size = 0
        const buf = []
        for await (const part of result.body) {
          size += part.byteLength
          if (size > 24 * 1024 * 1024) throw Object.assign(Error('响应过大，已保留旧数据'), { stop: true })
          buf.push(part)
        }
        const decoded = decode(Buffer.concat(buf).toString('utf8'))
        put.run(url, result.headers.get('etag') || null, Date.now(), pack(decoded))
        return decoded
      } catch (e) {
        problem = e
        if (e.stop || i === 1) break
        await new Promise((ok) => setTimeout(ok, 600))
      }
    }
    throw Error(
      problem.name === 'TimeoutError'
        ? '连接 GitHub 超时'
        : problem.cause?.code || problem.message || '网络连接失败',
    )
  }
  async function releases(src, { cached = false } = {}) {
    const all = []
    const root = 'https://api.github.com/repos/' + src.repo + '/releases?per_page=100&page='
    for (let page = 1; page <= 6; page++) {
      const chunk = await request(
        root + page,
        (text) => {
          const list = JSON.parse(text)
          if (!Array.isArray(list)) throw Error('发布记录格式不匹配')
          return { length: list.length, items: list.map((x) => releaseRecord(src.repo, x)).filter(Boolean) }
        },
        { cached },
      )
      all.push(...chunk.items)
      if (chunk.length < 100) break
    }
    return [...new Map(all.map((r) => [r.tag, r])).values()].sort((a, b) => b.at.localeCompare(a.at))
  }
  async function manifest(src, { cached = false } = {}) {
    if (!src.file) return null
    const apiUrl = 'https://api.github.com/repos/' + src.repo + '/contents/' + src.file
    const rawUrl = 'https://raw.githubusercontent.com/' + src.repo + '/HEAD/' + src.file
    const decode = (raw) => {
      if (!raw.trim() || /^\s*(?:<!doctype|<html)/i.test(raw)) throw Error('兼容表响应无效')
      return raw
    }
    if (cached && !get.get(apiUrl) && get.get(rawUrl)) return request(rawUrl, decode, { cached })
    try {
      return await request(apiUrl, decode, { cached })
    } catch (error) {
      if (error.message.includes('额度') || error.message.includes('受限')) throw error
      return request(rawUrl, decode, { cached })
    }
  }
  async function packageCommits(src, folder, { cached = false } = {}) {
    if (src.id !== 'droid' || !/^packages\/[A-Za-z0-9_.-]+$/.test(folder)) throw Error('无效的适配包目录')
    const rows = []
    for (let page = 1; page <= 4; page++) {
      const url =
        'https://api.github.com/repos/' +
        src.repo +
        '/commits?per_page=100&page=' +
        page +
        '&path=' +
        encodeURIComponent(folder)
      const chunk = await request(
        url,
        (text) => {
          const list = JSON.parse(text)
          if (!Array.isArray(list)) throw Error('提交列表无效')
          return packageLog(src.repo, list)
        },
        { cached },
      )
      rows.push(...chunk)
      if (chunk.length < 100) break
    }
    return rows
  }
  return { releases, manifest, packageCommits, stats: () => ({ hits, network }) }
}
