/// <reference types="vite/client" />
import { useEffect, useState } from 'react'

export const isPreview = import.meta.env.MODE === 'pages'

export type Card = {
  id: string
  title: string
  english: string
  system: string
  art: string | null
  artSource?: string
  coverPage?: string
  boxes?: { art: string; title: string; artSource: string }[]
  date: string
  projects: string[]
  systems: string[]
  videoOnly: boolean
  hasAuthors: boolean
  count: number
  kind: string
  subtitle: string
}
export type Project = {
  id: string
  name: string
  version: string
  repository: string
  guide: string
  platform: string
  kind: string
  description: string
  req: string
  count: number
  total: number
}
export type WorkDraft = { title: string; system: string }
export type BiliVideo = {
  adapter?: { name: string; note: string; github: string; system?: string } | null
  newGames?: WorkDraft[]
  bv: string
  mid: string
  author: string
  title: string
  time: string
  seconds: number
  cover: string
  category: string
  topic: string
  summary: string
  version: string
  games: string[]
  projects: string[]
  gameTitles: string[]
  projectTitles: string[]
}
export type Info = {
  videos: BiliVideo[]
  snapshot: string
  features: (Card & { link: string })[]
  highlights: Card[]
  latest: Card[]
  systems: string[]
  projects: Project[]
  total: number
  variants: number
  authorGames: number
  videoOnly: number
  saved: string[]
}
export type Adaptation = {
  workId?: string
  edition?: string
  original?: string
  coverPage?: string
  art?: string
  artSource?: string
  screen?: string
  origin: 'github' | 'bilibili'
  author: string
  platform: string
  mid?: string
  video?: string
  videos?: { bv: string; time: string; topic: string; summary: string; version: string }[]
  project: string
  name: string
  kind: string
  source: string
  target: string
  host?: string
  feature: string
  note: string
  requirement: string
  label: string
  date: string
  version: string
  preview?: string
}
export type Game = Card & { options: Adaptation[]; videos: BiliVideo[] }
export type Results = { total: number; page: number; limit: number; items: Card[] }
export const pages: Record<string, string> = {
  discover: '发现',
  library: '游戏库',
  projects: '双屏项目',
  videos: 'B 站动态',
  favorites: '我的收藏',
}
export function parseLocation() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?')
  return {
    path: (!isPreview && path === 'admin') || Object.hasOwn(pages, path) ? path : 'discover',
    params: new URLSearchParams(qs),
  }
}
export function link(path: string, values: Record<string, string> = {}) {
  const p = new URLSearchParams()
  Object.entries(values).forEach(([k, v]) => {
    if (v) p.set(k, v)
  })
  return '#/' + path + (p.size ? '?' + p.toString() : '')
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (isPreview) return (await import('./pages-api.mjs')).previewRequest<T>(path, options)
  const r = await fetch('/api/' + path, { ...options, headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error('请求失败')
  return (await r.json()) as T
}

export function useApi<T>(path: string, revision = 0) {
  const [data, set] = useState<{ key: string; value: T } | null>(null)
  const [fail, failed] = useState(false)
  const [n, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    failed(false)
    api<T>(path, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) set({ key: path, value })
      })
      .catch(() => {
        if (!controller.signal.aborted) failed(true)
      })
    return () => controller.abort()
  }, [path, revision, n])
  return { data: data?.key === path ? data.value : null, fail, retry: () => retry((x) => x + 1) }
}

export function device(id: string) {
  return ({ PC: 'PC', NGC: 'GameCube', SFC: 'SFC', Xbox360: 'Xbox 360' } as Record<string, string>)[id] || id
}
