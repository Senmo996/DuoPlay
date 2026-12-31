import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { TitleCard } from './TitleCard'
import type { ReactNode, SVGProps } from 'react'
import {
  ArrowUpRight,
  Check,
  TvMinimalPlay,
  Bookmark,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Gamepad2,
  Heart,
  Layers,
  LoaderCircle,
  Monitor,
  Search,
  SquareStack,
  X,
} from 'lucide-react'
import { device, link, useApi } from './model'
import { History } from './History'
import { GameVideos, contains } from './Videos'
import type { BiliVideo } from './model'
import { History as Clock } from 'lucide-react'
import './history.css'
import './editions.css'
import type { Card, Game, Project, Results } from './model'
export const UI = createContext<{
  saved: string[]
  toggle: (c: Card) => void
  open: (c: Card) => void
}>({ saved: [], toggle: () => {}, open: () => {} })

export function Github({ width = 17, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg width={width} height={width} fill="currentColor" viewBox="0 0 24 24" aria-hidden {...props}>
      <path d="M12 .7C5.63.7.47 5.86.47 12.23c0 5.09 3.3 9.41 7.88 10.94.58.1.79-.25.79-.56v-2.16c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.46-2.28 1.2-3.09-.11-.29-.52-1.46.12-3.05 0 0 .97-.31 3.17 1.18a10.98 10.98 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.64 1.59.23 2.76.11 3.05.75.81 1.2 1.83 1.2 3.09 0 4.43-2.69 5.4-5.26 5.69.42.36.79 1.06.79 2.14v3.17c0 .31.21.67.79.56A11.54 11.54 0 0 0 23.53 12.23C23.53 5.86 18.37.7 12 .7Z" />
    </svg>
  )
}

export function Status({ fail, retry }: { fail: boolean; retry: () => void }) {
  return (
    <div className="status" role="status">
      {fail ? (
        <>
          <p>暂时无法读取内容。</p>
          <button className="primary" onClick={retry}>
            重新加载
          </button>
        </>
      ) : (
        <LoaderCircle size={26} className="spin" aria-label="正在加载" />
      )}
    </div>
  )
}

export function Artwork({ game: g, large = false }: { game: Card; large?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<string | null>(null)
  const framed = g.artSource && g.art !== broken ? g.art : null
  const style = framed ? 'boxart' : ''
  return (
    <div
      aria-hidden="true"
      className={'artwork ' + style + ' console-' + g.system.split(' ')[0]}
      style={
        framed && loaded === framed
          ? ({ '--cover': 'url("' + new URL(framed, document.baseURI).href + '")' } as React.CSSProperties)
          : undefined
      }
    >
      {g.boxes && g.art !== broken ? (
        <div className="box-set">
          {g.boxes.map(({ art }) => (
            <img
              key={art}
              src={art}
              loading={large ? 'eager' : 'lazy'}
              alt=""
              onLoad={() => setLoaded(g.art)}
              onError={() => setBroken(g.art)}
            />
          ))}
        </div>
      ) : g.art && g.art !== broken ? (
        <img
          key={g.art}
          src={g.art}
          referrerPolicy="no-referrer"
          loading={large ? 'eager' : 'lazy'}
          alt=""
          draggable={false}
          onLoad={framed ? () => setLoaded(g.art) : undefined}
          onError={() => setBroken(g.art)}
        />
      ) : (
        <TitleCard game={g} />
      )}
    </div>
  )
}

export function Favorite({ game, bright = false }: { game: Card; bright?: boolean }) {
  const ui = useContext(UI),
    yes = ui.saved.includes(game.id)
  const action = yes ? '取消收藏' : '收藏'
  return (
    <button
      title={action}
      aria-label={action + ' ' + game.title}
      aria-pressed={yes}
      className={'circle favorite ' + (bright ? 'solid ' : '') + (yes ? 'liked' : '')}
      onClick={() => ui.toggle(game)}
    >
      <Heart size={bright ? 20 : 17} strokeWidth={2} fill={yes ? 'currentColor' : 'none'} />
    </button>
  )
}

export function GameCard({ game, layout = 'card' }: { game: Card; layout?: 'card' | 'row' | 'release' }) {
  const ui = useContext(UI)
  return (
    <article className={'game ' + layout}>
      <button
        type="button"
        className="game-button"
        onClick={() => ui.open(game)}
        aria-label={'查看 ' + game.title}
      >
        <Artwork game={game} />
        <span className="game-caption">
          <strong>{game.title}</strong>
          <span className="meta">
            {device(game.system)}
            <i />
            {layout === 'release' ? game.subtitle : game.kind}
            {game.count > 1 && layout !== 'release' ? (
              <span className="multiples">{game.count} 个方案</span>
            ) : null}
          </span>
        </span>
        {layout === 'release' ? (
          <>
            <time>{game.date.slice(5).replace('-', ' / ')}</time>
            <ChevronRight size={18} />
          </>
        ) : null}
      </button>
      {layout !== 'release' ? <Favorite game={game} bright={layout === 'row'} /> : null}
    </article>
  )
}

export function ProjectIcon({ project }: { project: Project }) {
  const id = project.id
  return (
    <span className={'proj-icon pi-' + id}>
      <svg
        viewBox="0 0 44 44"
        role="presentation"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {id === 'eden' ? (
          <>
            <path fill="currentColor" stroke="none" d="M25 5h4c6 0 10 5 10 10v14c0 6-4 10-10 10h-4z" />
            <path d="M19 6h-4a9 9 0 0 0-9 9v14a9 9 0 0 0 9 9h4V6Z" />
            <circle cx="12.5" cy="16" r="2" fill="currentColor" />
            <circle cx="32" cy="26" r="3.3" fill="white" stroke="none" />
          </>
        ) : id === 'gbads' || id === 'retrods' ? (
          <>
            <rect x="8" y="5" width="28" height="15" rx="3" />
            <rect x="6" y="24" width="32" height="14" rx="3" />
            <path d="M14 29v4m-2-2h4m12 1h.1m3-2h.1" />
            <path d="M20 28h4v6h-4z" strokeWidth="1.4" />
          </>
        ) : id === 'pixel' ? (
          <>
            <path d="m5 10 11-4 12 4 11-4v28l-11 4-12-4-11 4zM16 6v28m12-24v28" />
          </>
        ) : id === 'psp' || id === 'gba-duo' ? (
          <>
            <rect x="3" y="11" width="38" height="22" rx="8" />
            <rect x="14" y="15.5" width="16" height="13" rx="2" />
            <path d="M9 20v4m-2-2h4m23 1h.1m3-2h.1" />
          </>
        ) : id === 'emulnk' ? (
          <Layers x="5" y="5" width="34" height="34" />
        ) : id === 'droid' ? (
          <Monitor x="5" y="5" width="34" height="34" />
        ) : id === 'wii' ? (
          <SquareStack x="5" y="5" width="34" height="34" />
        ) : (
          <Gamepad2 x="4" y="4" width="36" height="36" />
        )}
      </svg>
    </span>
  )
}
export function Modal({
  label,
  close,
  children,
  extra = '',
}: {
  label: string
  close: () => void
  children: ReactNode
  extra?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    const original = document.body.style.overflow
    el.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = original
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={extra}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-body">{children}</div>
    </dialog>
  )
}

export function Detail({ id, close, project }: { id: string; close: () => void; project?: string }) {
  const { data: g, fail, retry } = useApi<Game>('games/' + encodeURIComponent(id))
  const [ix, select] = useState<number | null>(null)
  const [pane, choose] = useState(() => {
    const args = new URLSearchParams(location.hash.split('?')[1])
    return args.get('history') === '1' ? 'history' : args.get('videos') === '1' ? 'videos' : 'detail'
  })
  function setPane(name: string) {
    choose(name)
    const [page, raw] = location.hash.split('?')
    const args = new URLSearchParams(raw)
    args.delete('history')
    args.delete('videos')
    if (name !== 'detail') args.set(name, '1')
    window.history.replaceState(null, '', page + '?' + args)
  }
  const qs = new URLSearchParams(location.hash.split('?')[1])
  const defaultIx = () => {
    if (!g) return 0
    const mid = qs.get('author'),
      idx = qs.get('edition'),
      system = qs.get('system')
    if (mid) return g.options.findIndex((x) => x.mid === mid)
    if (id !== g.id) {
      const old = g.options.flatMap((x, i) => (x.workId === id ? [i] : []))
      if (old.length) return old[Number(idx)] ?? old[0]
    }
    if (idx && g.options[Number(idx)]) return Number(idx)
    const eligible = (x: Game['options'][number]) =>
      (!project || x.project === project || (project === 'bilibili' && !!x.mid) || project === 'bili-only') &&
      (!system || x.platform === system)
    const typed = qs.get('q')?.toLocaleLowerCase().trim()
    if (typed) {
      const match = g.options.findIndex(
        (x) =>
          eligible(x) &&
          (x.author.toLowerCase().includes(typed) ||
            x.videos?.some((y) => y.bv.toLowerCase() === typed) ||
            x.original?.toLowerCase() === typed ||
            x.edition?.toLowerCase() === typed),
      )
      if (match !== -1) return match
    }
    return g.options.findIndex(eligible)
  }
  const chosen = ix ?? Math.max(0, defaultIx())
  const o = g?.options[chosen]
  const shown = g && o?.art ? { ...g, art: o.art, artSource: o.artSource } : g
  function pick(index: number) {
    if (!g?.options[index]) return
    select(index)
    const args = new URLSearchParams(location.hash.split('?')[1])
    args.set('game', g.id)
    args.delete('author')
    args.delete('edition')
    const mid = g.options[index].mid
    if (mid) args.set('author', mid)
    else args.set('edition', String(index))
    window.history.replaceState(null, '', location.hash.split('?')[0] + '?' + args)
    if (pane === 'videos') setPane('detail')
    document.querySelector('.detail')?.closest('dialog')?.scrollTo(0, 0)
  }
  return (
    <Modal label="游戏详情" close={close} extra={g && g.count > 1 ? 'multi-edition' : 'single-edition'}>
      <button className="circle dismiss" aria-label="关闭" onClick={close}>
        <X size={19} />
      </button>
      {g && o && shown ? (
        <div className="detail">
          <div className="detail-top">
            <Artwork game={shown} large />
            <div className="detail-name">
              <span className="muted">
                {g.systems.map(device).join(' / ')} · {g.count} 个适配方案
              </span>
              <h2>{g.title}</h2>
              {g.english !== g.title && <p>{g.english}</p>}
              {g.boxes ? (
                <div className="box-sources">
                  游典封面
                  {g.boxes.map((box, i) => (
                    <a
                      key={box.art}
                      href={box.artSource}
                      aria-label={box.title + '的游典封面'}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {i + 1}
                      <ArrowUpRight size={12} />
                    </a>
                  ))}
                </div>
              ) : (
                (shown.artSource || o.coverPage || g.coverPage) && (
                  <a
                    className="cover-source"
                    href={shown.artSource || o.coverPage || g.coverPage}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shown.artSource ? '封面来自游典图鉴' : '在游典查看封面'} <ArrowUpRight size={13} />
                  </a>
                )
              )}
            </div>
          </div>
          <div className="detail-tabs">
            <button aria-pressed={pane === 'detail'} onClick={() => setPane('detail')}>
              适配详情
            </button>
            <button aria-pressed={pane === 'history'} onClick={() => setPane('history')}>
              <Clock size={16} />
              更新历史
            </button>
            {g.videos.length > 0 && (
              <button aria-pressed={pane === 'videos'} onClick={() => setPane('videos')}>
                B 站动态 {g.videos.length}
              </button>
            )}
          </div>
          {pane === 'videos' && g.videos.length ? (
            <GameVideos items={g.videos} onPick={(mid) => pick(g.options.findIndex((x) => x.mid === mid))} />
          ) : (
            <div className="edition-stage">
              {g.count > 1 && (
                <aside className="edition-options" aria-label="作者与版本">
                  <div className="edition-count">
                    选择作者版本 <span>{g.count}</span>
                  </div>
                  <div className="edition-list">
                    {g.options.map((v, i) => (
                      <button
                        key={i}
                        aria-pressed={chosen === i}
                        onClick={() => pick(i)}
                        title={[v.author, v.name, v.edition].filter(Boolean).join(' · ')}
                        type="button"
                      >
                        <span className={'source-dot ' + v.origin}>
                          {v.origin === 'github' ? <Github width={17} /> : <TvMinimalPlay size={17} />}
                        </span>
                        <span className="branch-label">
                          <b>{v.author}</b>
                          <small>
                            {device(v.platform)} · {v.name}
                          </small>
                          {v.edition && v.edition !== g.title && <small>{v.edition}</small>}
                        </span>
                        {chosen === i && <Check size={16} className="selected-mark" />}
                      </button>
                    ))}
                  </div>
                  <div className="select">
                    <select
                      id="versions"
                      value={chosen}
                      aria-label="选择作者版本"
                      onChange={(e) => pick(+e.target.value)}
                    >
                      {g.options.map((v, i) => (
                        <option key={i} value={i}>
                          {v.author} · {device(v.platform)} · {v.name} {v.edition || ''} {v.version}
                        </option>
                      ))}
                    </select>
                    <ChevronsUpDown size={16} />
                  </div>
                </aside>
              )}
              <div className="edition-content">
                {pane === 'history' ? (
                  <>
                    <div className="history-source">
                      {o.author} · {o.name}
                    </div>
                    <History id={g.id} key={chosen} ix={chosen} version={o.version} />
                  </>
                ) : (
                  <>
                    <div className="detail-section" key={chosen}>
                      <div className="option-title">
                        <b>{o.name}</b>
                        {o.version && <span>{o.version}</span>}
                      </div>
                      <div className="meta variant-byline">
                        <span>{o.author}</span>
                        <i />
                        {device(o.platform)}
                        <i />
                        {o.kind}
                        {o.date && (
                          <>
                            <i />
                            <time>{o.date.replaceAll('-', '.')}</time>
                          </>
                        )}
                      </div>
                      {o.edition && o.edition !== g.title && (
                        <p className="edition-title">对应版本　{o.edition}</p>
                      )}
                      <h3>下屏功能</h3>
                      <p>{o.feature}</p>
                      {o.screen && !o.preview && (
                        <details className="preview">
                          <summary>
                            查看原作画面 <ChevronRight size={15} />
                          </summary>
                          <img
                            className="game-screen"
                            src={o.screen}
                            loading="lazy"
                            alt={g.title + ' 原作画面'}
                          />
                        </details>
                      )}
                      {o.preview && (
                        <details className="preview">
                          <summary>
                            查看项目截图
                            <ChevronRight size={15} />
                          </summary>
                          <img
                            src={o.preview}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            alt={g.title + ' · ' + o.name + ' 的双屏适配截图'}
                          />
                        </details>
                      )}
                      {(o.requirement || o.note) && (
                        <>
                          <h3>{o.mid ? '适配说明' : '运行要求'}</h3>
                          <p>
                            {o.requirement} {o.note}
                          </p>
                        </>
                      )}
                      <div className="linkrow">
                        {o.host && (
                          <a href={o.host} target="_blank" rel="noreferrer">
                            获取 {o.project === 'eden' ? 'Eden Duo' : 'GBADuo'} <ArrowUpRight size={14} />
                          </a>
                        )}
                        {o.origin === 'github' && o.source !== o.target && (
                          <a href={o.source} target="_blank" rel="noreferrer">
                            项目说明 <ArrowUpRight size={14} />
                          </a>
                        )}
                        {o.mid && o.origin === 'github' && (
                          <a href={o.video} target="_blank" rel="noreferrer">
                            B 站原视频 <ArrowUpRight size={14} />
                          </a>
                        )}
                        {o.mid && (
                          <button className="watch-author" onClick={() => setPane('history')}>
                            查看更新记录 <ChevronRight size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="detail-actions">
                      <a className="primary" href={o.target} target="_blank" rel="noreferrer">
                        {o.origin === 'bilibili' ? <TvMinimalPlay size={18} /> : <Github width={18} />}
                        {o.label}
                        <ArrowUpRight size={16} />
                      </a>
                      <Favorite game={g} bright />
                    </div>
                    <div className="disclaimer">
                      {o.origin === 'bilibili' ? (
                        <>
                          <TvMinimalPlay size={15} />
                          此作者版本暂未收录 GitHub 地址，获取方式请看原视频说明。
                        </>
                      ) : (
                        <>
                          <Download size={15} />
                          前往 GitHub 获取适配工具或插件，原版游戏文件需自备。
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <Status fail={fail} retry={retry} />
      )}
    </Modal>
  )
}

export function SearchBox({ close, videos }: { close: () => void; videos: BiliVideo[] }) {
  const [q, set] = useState(''),
    [term, search] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [hover, highlight] = useState(-1)
  const ui = useContext(UI)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    const t = setTimeout(() => {
      search(q)
      highlight(-1)
    }, 120)
    return () => clearTimeout(t)
  }, [q])
  const { data, fail, retry } = useApi<Results>('games?limit=6&q=' + encodeURIComponent(term))
  const videoHits = term ? videos.filter((v) => contains(v, term)) : []
  function all() {
    close()
    location.hash = link(data?.total === 0 && videoHits.length ? 'videos' : 'library', { q: q.trim() })
  }
  return (
    <Modal label="搜索游戏" close={close} extra="search-dialog">
      <div className="search-input">
        <Search size={21} />
        <input
          autoFocus
          aria-label="搜索游戏或项目"
          placeholder="搜索游戏、项目或游戏代码"
          value={q}
          ref={input}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              if (hover < 0 || !data?.items[hover]) all()
              else ui.open(data.items[hover])
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              highlight((v) => Math.min(v + 1, (data?.items.length || 0) - 1))
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              highlight((v) => Math.max(v - 1, -1))
            }
          }}
        />
        <button onClick={close} aria-label="关闭搜索">
          <X size={19} />
        </button>
      </div>
      <div className="suggest">
        <h3>{term ? '搜索结果' : '热门搜索'}</h3>
        {data ? (
          data.items.map((g, i) => (
            <button key={g.id} className={i === hover ? 'active' : ''} onClick={() => ui.open(g)}>
              <Artwork game={g} />
              <span>
                {g.title}
                <small>
                  {g.system} · {g.subtitle}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))
        ) : (
          <Status fail={fail} retry={retry} />
        )}
        {videoHits.length > 0 && (
          <a className="v-banner" href={link('videos', { q: term })} onClick={close}>
            查看 {videoHits.length} 条 B 站动态 <ChevronRight size={14} />
          </a>
        )}
        {data?.total === 0 && !videoHits.length ? (
          <p className="muted">没找到相关游戏，试试英文名或游戏代码。</p>
        ) : null}
        {data && data.total > 0 && (
          <button className="see-results" onClick={all}>
            查看全部 {data.total} 条结果 <ChevronRight size={15} />
          </button>
        )}
      </div>
    </Modal>
  )
}
export const emptySymbol = <Bookmark size={34} strokeWidth={1.6} />
