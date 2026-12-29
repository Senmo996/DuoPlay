import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CirclePlay,
  Play,
  Search,
  TvMinimalPlay,
  X,
} from 'lucide-react'
import { link } from './model'
import type { BiliVideo } from './model'
import './videos.css'

export const kinds = ['发布更新', '汉化适配', '实机演示', '使用教程']
export const original = (bv: string) => 'https://www.bilibili.com/video/' + bv + '/'
export const byAuthor = (mid: string) => 'https://space.bilibili.com/' + mid
export const dateCN = (stamp: string) =>
  new Date(Date.parse(stamp) + 8 * 3600000).toISOString().slice(0, 10).replaceAll('-', '.')
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s\-:：·]/g, '')
    .replaceAll('马里奥', '马力欧')
export const contains = (v: BiliVideo, text: string) => {
  const terms = [
    v.topic,
    v.title,
    v.summary,
    v.author,
    v.mid,
    v.bv,
    v.version,
    v.category,
    ...(v.gameTitles || []),
    ...(v.projectTitles || []),
  ].join(' ')
  return text
    .trim()
    .split(/\s+/)
    .every((t) => normalize(terms).includes(normalize(t)))
}
function duration(s: number) {
  const hours = Math.floor(s / 3600)
  return (
    (hours ? hours + ':' : '') +
    String(Math.floor(s / 60) % 60).padStart(2, '0') +
    ':' +
    String(s % 60).padStart(2, '0')
  )
}
export function Poster({ v }: { v: BiliVideo }) {
  const [failed, error] = useState(false)
  return (
    <div className={'poster poster-' + v.mid.slice(-1)}>
      <TvMinimalPlay size={37} strokeWidth={1.5} />
      {!failed && v.cover && (
        <img src={v.cover} loading="lazy" alt="" referrerPolicy="no-referrer" onError={() => error(true)} />
      )}
      <span className="duration">
        <Play size={11} fill="currentColor" />
        {duration(v.seconds)}
      </span>
    </div>
  )
}
export function Post({ v, short = false }: { v: BiliVideo; short?: boolean }) {
  return (
    <article className="video-card">
      <a title={v.title} href={original(v.bv)} target="_blank" rel="noreferrer" className="video-main">
        <Poster v={v} />
        <div className="video-class">
          <span>{v.category}</span>
          {v.version && <b>v{v.version}</b>}
          <ArrowUpRight size={15} />
        </div>
        <h3>{v.topic}</h3>
        {!short && v.summary && <p>{v.summary}</p>}
      </a>
      <div className="v-byline">
        <a href={link('videos', { mid: v.mid })} title={'查看 ' + v.author + ' 的稿件'}>
          {v.author}
        </a>
        <time>{dateCN(v.time)}</time>
      </div>
      {!short && (
        <div className="v-tags">
          {v.projects.map((id, i) => (
            <a href={link('videos', { project: id })} key={id}>
              {v.projectTitles[i]}
            </a>
          ))}
          {v.games.map((g, i) => (
            <a
              key={g}
              href={link('videos', v.adapter ? { game: g, author: v.mid } : { game: g, videos: '1' })}
              title={'查看 ' + v.gameTitles[i]}
            >
              {v.gameTitles[i]} <ChevronRight size={12} />
            </a>
          ))}
        </div>
      )}
    </article>
  )
}
export function VideoStrip({ items }: { items: BiliVideo[] }) {
  if (!items.length) return null
  return (
    <section className="section">
      <div className="section-head">
        <h2>B 站动态</h2>
        <a href={link('videos')}>
          查看全部
          <ChevronRight size={15} />
        </a>
      </div>
      <div className="video-grid home-videos">
        {items.slice(0, 4).map((v) => (
          <Post key={v.bv} v={v} short />
        ))}
      </div>
    </section>
  )
}
export function GameVideos({ items, onPick }: { items: BiliVideo[]; onPick: (mid: string) => void }) {
  return (
    <div className="game-videos">
      <p>同款游戏的不同作者方案和演示，点击前往 B 站原视频。</p>
      {items.map((v) => (
        <article key={v.bv}>
          <a className="video-detail" href={original(v.bv)} target="_blank" rel="noreferrer" title={v.title}>
            <Poster v={v} />
            <div>
              <div className="video-class">
                <span>{v.category}</span>
                {v.version && <b>v{v.version}</b>}
                <ArrowUpRight size={14} />
              </div>
              <h3>{v.topic}</h3>
              <p>{v.summary}</p>
            </div>
          </a>
          <div className="v-byline">
            <a href={link('videos', { mid: v.mid })}>{v.author}</a>
            {v.adapter && (
              <button className="back-to-author" onClick={() => onPick(v.mid)}>
                查看作者方案 <ChevronRight size={13} />
              </button>
            )}
            <time>{dateCN(v.time)}</time>
          </div>
        </article>
      ))}
    </div>
  )
}
export function Videos({ items, params }: { items: BiliVideo[]; params: URLSearchParams }) {
  const mid = params.get('mid') || '',
    category = params.get('category') || '',
    project = params.get('project') || '',
    q = params.get('q') || ''
  const [text, update] = useState(q)
  const [size, more] = useState(16)
  const authors = Array.from(new Map(items.map((v) => [v.mid, v.author])).entries())
  const projects = Array.from(
    new Map(items.flatMap((v) => v.projects.map((id, i) => [id, v.projectTitles[i]] as const))).entries(),
  )
  const matches = items.filter(
    (v) =>
      (!mid || mid === v.mid) &&
      (!category || category === v.category) &&
      (!project || v.projects.includes(project)) &&
      contains(v, text),
  )
  function url(k: string, v: string) {
    const query = { mid, category, project, q: text.trim(), [k]: v }
    return link('videos', query)
  }
  useEffect(() => {
    update(q)
  }, [q])
  useEffect(() => {
    more(16)
  }, [mid, category, project, text])
  const owner = authors.find((x) => x[0] === mid)
  return (
    <section className="wrap inner video-page">
      <h1>B 站动态</h1>
      <p className="intro">
        来自 {authors.length} 位 UP 主的 {items.length} 条双屏发布、演示和教程。点击封面查看原视频。
      </p>
      <div className="v-filter">
        <label className="input">
          <Search size={17} />
          <input
            value={text}
            onChange={(e) => update(e.target.value)}
            aria-label="搜索 B 站"
            placeholder="游戏、UP 主、版本或 BV 号"
          />
          {text && (
            <button aria-label="清空视频搜索" onClick={() => update('')}>
              <X size={16} />
            </button>
          )}
        </label>
        {(
          [
            ['mid', '全部 UP 主', authors],
            ['project', '全部项目', projects],
          ] as const
        ).map(([k, n, opts]) => (
          <label key={k} className="v-select">
            <select
              aria-label={n}
              value={k === 'mid' ? mid : project}
              onChange={(e) => {
                location.hash = url(k, e.target.value)
              }}
            >
              <option value="">{n}</option>
              {opts.map(([id, t]) => (
                <option key={id} value={id}>
                  {t}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        ))}
        {owner && (
          <a className="v-space" href={byAuthor(owner[0])} target="_blank" rel="noreferrer">
            UP 主空间 <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      <div className="v-cats">
        {['', ...kinds].map((c) => (
          <a key={c} href={url('category', c)} aria-current={category === c ? 'true' : undefined}>
            {c || '全部'}
          </a>
        ))}
      </div>
      <div className="result-line" aria-live="polite">
        共 {matches.length} 条视频
        {(mid || project || text || category) && (
          <a href={link('videos')} onClick={() => update('')}>
            重置筛选
          </a>
        )}
      </div>
      {matches.length ? (
        <div className="video-grid">
          {matches.slice(0, size).map((v) => (
            <Post key={v.bv} v={v} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <CirclePlay size={38} />
          <h2>没有找到相关视频</h2>
          <p>可尝试其他游戏名或 UP 主。</p>
        </div>
      )}
      {matches.length > size && (
        <div className="v-more">
          <button className="primary" onClick={() => more((n) => n + 16)}>
            显示更多 <ChevronDown size={16} />
          </button>
        </div>
      )}
    </section>
  )
}
