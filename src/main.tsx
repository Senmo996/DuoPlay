import { lazy, Suspense, useContext, useEffect, useRef, useState } from 'react'
const Admin =
  import.meta.env.MODE === 'pages' ? null : lazy(() => import('./Admin').then((m) => ({ default: m.Admin })))
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  LayoutGrid,
  List,
  Moon,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react'
import { api, device, isPreview, link, pages, parseLocation, useApi } from './model'
import type { Card, Info, Project, Results } from './model'
import { UI, GameCard, ProjectIcon, Status, Detail, SearchBox, Github, emptySymbol } from './parts'
import './style.css'
import { Videos, VideoStrip, Post, contains } from './Videos'

const banners: Record<string, string> = {
  silk: '上屏探索纺络王国，下屏随时查看地图、切换纹章。',
  botw: '在海拉鲁自由探索，随手切换装备、追踪任务。',
  stardew: '让农场铺满上屏，在下屏整理背包、查看作物。',
}
function Header({ page, search }: { page: string; search: () => void }) {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  function theme() {
    const t = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = t
    setDark(!dark)
    try {
      localStorage.setItem('duoplay-theme', t)
    } catch {
      /* Theme stays local to this tab. */
    }
  }
  return (
    <header className="top">
      <div className="wrap header">
        <a className="brand" href="#/discover">
          <img src={import.meta.env.BASE_URL + 'duoplay.svg'} alt="" />
          DuoPlay
        </a>
        <nav aria-label="主导航">
          {Object.entries(pages).map(([id, title]) => (
            <a href={link(id)} key={id} aria-current={id === page ? 'page' : undefined}>
              {title}
            </a>
          ))}
        </nav>
        <div className="tools">
          <button type="button" aria-label="打开搜索" className="quick-search" onClick={search}>
            <Search size={17} />
            <span>搜索游戏或项目</span>
            <kbd>/</kbd>
          </button>
          <button
            className="circle theme"
            title={dark ? '切换到浅色模式' : '切换到深色模式'}
            aria-label={dark ? '切换到浅色模式' : '切换到深色模式'}
            onClick={theme}
          >
            {dark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </div>
      </div>
    </header>
  )
}
function Hero({ games }: { games: Info['features'] }) {
  const [n, choose] = useState(0)
  const { open } = useContext(UI)
  const g = games[n],
    copy = banners[g.id]
  const swipe = useRef<number | null>(null)
  function move(delta: number) {
    choose((i) => (i + delta + games.length) % games.length)
  }
  return (
    <section
      className={'hero hero-' + g.id}
      aria-label="编辑精选"
      aria-roledescription="轮播图"
      onTouchStart={(e) => {
        swipe.current = e.touches[0].clientX
      }}
      onTouchEnd={(e) => {
        if (swipe.current === null) return
        const dx = e.changedTouches[0].clientX - swipe.current
        if (Math.abs(dx) > 56) move(dx > 0 ? -1 : 1)
        swipe.current = null
      }}
    >
      <div key={g.id} className="hero-visual" onClick={() => open(g)}>
        <img
          fetchPriority="high"
          src={import.meta.env.BASE_URL + 'hero/' + g.id + '.webp'}
          alt={g.title + ' 双屏效果概念图'}
          draggable={false}
        />
      </div>
      <div key={'text-' + g.id} aria-live="polite" className="hero-text">
        <div className="eyebrow">
          <Sparkles size={16} strokeWidth={2.2} />
          编辑精选
        </div>
        <h1>{g.title}</h1>
        <p>{copy}</p>
        <div className="actions">
          <button className="primary" onClick={() => open(g)}>
            查看详情
            <ChevronRight size={17} strokeWidth={2.4} />
          </button>
          <a href={g.link} target="_blank" rel="noreferrer">
            <Github width={19} />
            GitHub 下载
            <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
      <div className="hero-controls">
        <div className="dots">
          {games.map((item, i) => (
            <button
              key={item.id}
              aria-label={'切换至' + item.title}
              aria-pressed={n === i}
              onClick={() => choose(i)}
            >
              <span />
            </button>
          ))}
        </div>
        <div className="arrows">
          <button className="circle" aria-label="上一张" onClick={() => move(-1)}>
            <ChevronLeft size={20} />
          </button>
          <button className="circle" aria-label="下一张" onClick={() => move(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
    </section>
  )
}

function SectionTitle({ title, href }: { title: string; href: string }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      <a href={href} aria-label={'查看全部' + title}>
        查看全部 <ChevronRight size={15} strokeWidth={2.2} />
      </a>
    </div>
  )
}
function ProjectTile({ p, full = false, count = 0 }: { p: Project; full?: boolean; count?: number }) {
  return (
    <article className={'project-tile' + (full ? ' full' : '')}>
      <a className="project-link" href={link('library', { project: p.id })}>
        <ProjectIcon project={p} />
        <div>
          <h3>{p.name}</h3>
          <p>{p.platform}</p>
        </div>
        {!full && <ChevronRight className="tile-arr" size={18} />}
      </a>
      {full && (
        <>
          <p className="about">{p.description}</p>
          {count > 0 && (
            <a className="project-videos" href={link('videos', { project: p.id })}>
              B 站相关视频 · {count} <ChevronRight size={14} />
            </a>
          )}
          <div className="project-footer">
            <a href={link('library', { project: p.id })}>
              {p.count} 条适配 <ChevronRight size={15} />
            </a>
            <a href={p.repository} aria-label={p.name + ' GitHub'} target="_blank" rel="noreferrer">
              <Github width={16} />
              GitHub
              <ArrowUpRight size={13} />
            </a>
          </div>
        </>
      )}
    </article>
  )
}
function Discover({ data }: { data: Info }) {
  return (
    <div className="wrap home">
      {data.features.length > 0 && (
        <Hero key={data.features.map((x) => x.id).join(',')} games={data.features} />
      )}
      <section className="section">
        <SectionTitle title="热门游戏" href={link('library')} />
        <div className="game-grid highlights">
          {data.highlights.map((g) => (
            <GameCard game={g} key={g.id} />
          ))}
        </div>
      </section>
      <section className="section">
        <SectionTitle title="双屏项目" href={link('projects')} />
        <div className="project-grid brief">
          {['gbads', 'eden', 'psp', 'retrods'].map((id) => (
            <ProjectTile p={data.projects.find((p) => p.id === id)!} key={id} />
          ))}
        </div>
      </section>
      <VideoStrip items={data.videos} />
      <section className="section">
        <div className="section-head">
          <h2>单款移植动态</h2>
          <a href={link('library', { project: 'ports', sort: 'new' })}>
            查看全部 <ChevronRight size={15} />
          </a>
        </div>
        <div className="release-grid">
          {data.latest.map((g) => (
            <GameCard game={g} key={g.id} layout="release" />
          ))}
        </div>
      </section>
    </div>
  )
}

function Projects({ items, videos }: { items: Project[]; videos: Info['videos'] }) {
  return (
    <section className="wrap inner">
      <h1>双屏项目</h1>
      <p className="intro">按项目查找已适配的游戏，比较支持的原游戏平台和下屏功能。</p>
      <div className="project-grid projects">
        {items.map((p) => (
          <ProjectTile p={p} key={p.id} full count={videos.filter((v) => v.projects.includes(p.id)).length} />
        ))}
      </div>
    </section>
  )
}

type Route = ReturnType<typeof parseLocation>
function Filter({
  label,
  value,
  items,
  change,
}: {
  label: string
  value: string
  items: string[][]
  change: (v: string) => void
}) {
  return (
    <label className={'filter ' + (value ? 'chosen' : '')}>
      <span>{items.find(([v]) => value === v)?.[1] || label}</span>
      <ChevronDown size={15} />
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {items.map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  )
}

function Library({ route, data }: { route: Route; data: Info }) {
  const { saved } = useContext(UI)
  const { params, path } = route
  const favorites = path === 'favorites'
  const [text, setText] = useState(params.get('q') || '')
  const q = params.get('q') || ''
  const [list, view] = useState(() => {
    try {
      return localStorage.getItem('game-layout') === 'row'
    } catch {
      return false
    }
  })
  const query = new URLSearchParams(params)
  query.delete('game')
  query.set('limit', '25')
  if (favorites) query.set('saved', '1')
  const project = query.get('project') || ''
  const {
    data: items,
    fail,
    retry,
  } = useApi<Results>('games?' + query.toString(), data.variants * 1000 + (favorites ? saved.length : 0))
  function filter(k: string, v: string, replace = false) {
    const options = new URLSearchParams(location.hash.split('?')[1] || '')
    options.delete('page')
    options.delete('game')
    options.delete('author')
    options.delete('edition')
    if (v) options.set(k, v)
    else options.delete(k)
    const next = link(path, Object.fromEntries(options))
    if (replace) location.replace(next)
    else location.hash = next
  }
  useEffect(() => {
    setText(q)
  }, [q])
  useEffect(() => {
    if (text === q) return
    const id = setTimeout(() => filter('q', text, true), 200)
    return () => clearTimeout(id)
  }, [text, q])
  function layout(row: boolean) {
    view(row)
    try {
      localStorage.setItem('game-layout', row ? 'row' : 'grid')
    } catch {
      /* optional */
    }
  }
  const showYoudian = query.get('art') === 'youdian'
  const boxGrid =
    showYoudian ||
    ['GBA', 'GB', 'GBC', 'GB / GBC', 'NGC', 'FC', 'SFC', 'N64', 'MD', 'PS1', 'PS2', 'PSP', 'Wii'].includes(
      query.get('system') || '',
    ) ||
    ['gbads', 'gba-duo', 'wii', 'dsnes', 'psp', 'retrods', 'pixel', 'emulnk'].includes(project)
  const dirty = !!(q || query.get('system') || project || showYoudian)
  const results =
    !favorites && !showYoudian && !query.get('system') && (q || project)
      ? data.videos.filter(
          (v) =>
            (!project || v.projects.includes(project) || (project === 'bilibili' && !!v.adapter)) &&
            contains(v, q),
        )
      : []
  const count = results.length
  return (
    <section className="wrap inner">
      <h1>{favorites ? '我的收藏' : '游戏库'}</h1>
      <p className="intro">
        {favorites
          ? '在这个浏览器中收藏的游戏，随时回来查看。'
          : data.total +
            ' 个游戏条目 · ' +
            data.variants +
            ' 条双屏适配方案' +
            (isPreview ? ' · ' + data.snapshot + ' 快照' : '')}
      </p>
      {!favorites && (
        <div className="source-filter" aria-label="版本来源">
          {[
            ['', '全部游戏', data.total],
            ['bilibili', 'B 站作者版', data.authorGames],
            ['bili-only', 'B 站独有', data.videoOnly],
          ].map(([key, title, n]) => (
            <a
              key={key}
              aria-current={project === key ? 'true' : undefined}
              href={link(path, { project: String(key) })}
            >
              {title} <span>{n}</span>
            </a>
          ))}
        </div>
      )}
      <div className="filters">
        <label className="input">
          <Search size={18} />
          <input
            aria-label="筛选游戏"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="搜索游戏、作者或项目"
          />
          {text && (
            <button aria-label="清空关键词" onClick={() => setText('')}>
              <X size={16} />
            </button>
          )}
        </label>
        <Filter
          label="游戏平台"
          value={query.get('system') || ''}
          change={(v) => filter('system', v)}
          items={[['', '全部平台'], ...data.systems.map((k) => [k, device(k)])]}
        />
        <Filter
          label="适配项目"
          value={project}
          change={(v) => filter('project', v)}
          items={[
            ['', '全部项目'],
            ['bilibili', 'B 站作者版'],
            ['bili-only', 'B 站独有'],
            ['ports', '单款移植'],
            ...data.projects.map((p) => [p.id, p.name]),
          ]}
        />
        <Filter
          label="排序"
          value={query.get('sort') || ''}
          change={(v) => filter('sort', v)}
          items={[
            ['', '推荐顺序'],
            ['new', '最近发布'],
            ['count', '方案最多'],
            ['name', '按名称'],
          ]}
        />
        <div className="switcher">
          <button aria-label="网格视图" aria-pressed={!list} onClick={() => layout(false)}>
            <LayoutGrid size={18} />
          </button>
          <button aria-label="列表视图" aria-pressed={list} onClick={() => layout(true)}>
            <List size={20} />
          </button>
        </div>
      </div>
      {count > 0 && (
        <a className="v-banner" href={link('videos', { q, project })}>
          在 B 站动态中找到 {count} 条相关视频 <ChevronRight size={15} />
        </a>
      )}
      {!items ? (
        <Status fail={fail} retry={retry} />
      ) : (
        <>
          <div className="result-line" aria-live="polite">
            {items.total === 0 && count
              ? '暂未收录匹配的 GitHub 方案，以下为 B 站相关稿件'
              : (showYoudian ? '游典封面 · ' : '') + '共 ' + items.total + ' 个条目'}
            {dirty && <a href={link(path)}>重置筛选</a>}
          </div>
          {items.total ? (
            <div className={list ? 'rows' : boxGrid ? 'game-grid box-grid' : 'game-grid'}>
              {items.items.map((g) => (
                <GameCard key={g.id} game={g} layout={list ? 'row' : 'card'} />
              ))}
            </div>
          ) : count ? (
            <div className="video-grid">
              {results.slice(0, 8).map((v) => (
                <Post key={v.bv} v={v} />
              ))}
            </div>
          ) : (
            <div className="empty">
              {favorites && !dirty ? emptySymbol : <Search size={34} />}
              <h2>{favorites && !dirty ? '还没有收藏' : '没有匹配的游戏'}</h2>
              <p>
                {favorites && !dirty
                  ? '点击游戏封面上的爱心，就能在这里找到它。'
                  : '试试英文名、其他关键词或更换筛选条件。'}
              </p>
              <a className="primary" href={link(favorites && !dirty ? 'library' : path)}>
                {favorites && !dirty ? '去游戏库看看' : '清空筛选'}
              </a>
            </div>
          )}
          {items.total > items.limit && (
            <div className="pagination">
              <button
                className="circle"
                disabled={items.page <= 1}
                onClick={() => filter('page', String(items.page - 1))}
                aria-label="上一页"
              >
                <ChevronLeft />
              </button>
              {items.page} / {Math.ceil(items.total / items.limit)}
              <button
                className="circle"
                disabled={items.page >= Math.ceil(items.total / items.limit)}
                onClick={() => filter('page', String(items.page + 1))}
                aria-label="下一页"
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
function App() {
  const [revision, refresh] = useState(0)
  useEffect(() => {
    const reload = () => {
      if (!document.hidden) refresh((count) => count + 1)
    }
    const t = setInterval(reload, 60000)
    window.addEventListener('focus', reload)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', reload)
    }
  }, [])
  const [route, setRoute] = useState(parseLocation)
  const [search, setSearch] = useState(false)
  const { data, fail, retry } = useApi<Info>('overview', revision)
  const [saved, setSaved] = useState<string[] | null>(null)
  const [notice, message] = useState('')
  const lock = useRef(false)
  const game = route.params.get('game')
  const previous = useRef(route)
  const detailFromApp = useRef(false)
  useEffect(() => {
    const nav = () => {
      const next = parseLocation()
      setSearch(false)
      const old = previous.current
      if (old.path === 'admin' && next.path !== 'admin') refresh((count) => count + 1)
      if (old.path !== next.path) message('')
      if (
        old.path !== next.path ||
        old.params.get('page') !== next.params.get('page') ||
        old.params.get('project') !== next.params.get('project')
      )
        window.scrollTo(0, 0)
      if (!next.params.has('game')) detailFromApp.current = false
      previous.current = next
      setRoute(next)
    }
    window.addEventListener('hashchange', nav)
    return () => window.removeEventListener('hashchange', nav)
  }, [])
  useEffect(() => {
    document.title = (pages[route.path] || '管理后台') + ' · DuoPlay'
    const handle = (e: KeyboardEvent) => {
      if (
        !game &&
        !search &&
        !e.isComposing &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) &&
        (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))
      ) {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [game, search, route.path])
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => message(''), 1900)
      return () => clearTimeout(t)
    }
  }, [notice])
  if (!data) return <Status fail={fail} retry={retry} />
  const current = saved ?? data.saved
  const open = (c: Card) => {
    setSearch(false)
    detailFromApp.current = true
    location.hash = link(route.path, { ...Object.fromEntries(route.params), game: c.id })
  }
  const close = () => {
    if (detailFromApp.current) {
      history.back()
      return
    }
    const params = new URLSearchParams(route.params)
    params.delete('game')
    params.delete('history')
    params.delete('videos')
    params.delete('author')
    params.delete('edition')
    location.replace(link(route.path, Object.fromEntries(params)))
  }
  async function toggle(g: Card) {
    if (lock.current) return
    lock.current = true
    const remove = current.includes(g.id)
    try {
      const r = await api<{ saved: string[] }>('saved/' + g.id, { method: remove ? 'DELETE' : 'PUT' })
      setSaved(r.saved)
      message(remove ? '已取消收藏' : '已添加到我的收藏')
    } catch {
      message('未能保存，请稍后重试')
    } finally {
      lock.current = false
    }
  }
  return (
    <UI.Provider value={{ open, saved: current, toggle }}>
      <Header page={route.path} search={() => setSearch(true)} />
      <main>
        {Admin && route.path === 'admin' ? (
          <Suspense fallback={<div className="status">正在载入后台…</div>}>
            <Admin key={route.params.get('tab') || 'admin'} projects={data.projects} />
          </Suspense>
        ) : route.path === 'discover' ? (
          <Discover data={data} />
        ) : route.path === 'projects' ? (
          <Projects items={data.projects} videos={data.videos} />
        ) : route.path === 'videos' ? (
          <Videos items={data.videos} params={route.params} />
        ) : (
          <Library route={route} data={data} key={route.path} />
        )}
      </main>
      <footer className="wrap">
        <span>
          DuoPlay <i /> 双屏游戏库　
          {isPreview ? (
            <a href="https://github.com/Senmo996/DuoPlay" target="_blank" rel="noreferrer">
              GitHub 项目 ↗
            </a>
          ) : (
            <a href={route.path === 'admin' ? link('discover') : link('admin')}>
              {route.path === 'admin' ? '返回前台' : '管理后台'}
            </a>
          )}
        </span>
        <span>
          {isPreview ? '静态预览 · ' : ''}资料截至 {data.snapshot.replaceAll('-', '.')} · 下载前请核对游戏版本
        </span>
      </footer>
      {search && <SearchBox videos={data.videos} close={() => setSearch(false)} />}
      {game && (
        <Detail key={game} id={game} close={close} project={route.params.get('project') || undefined} />
      )}
      {notice && !game && (
        <div className="toast" role="status">
          {notice.startsWith('已') ? <Check size={17} /> : <Heart size={17} />} {notice}
        </div>
      )}
    </UI.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
