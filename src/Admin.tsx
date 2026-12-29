import { useEffect, useRef, useState } from 'react'
import { Discovery, type DiscoveryData } from './Discovery'
import {
  ChevronDown,
  ArrowUpRight,
  Check,
  CircleCheck,
  Clock3,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileClock,
  Gamepad2,
  Inbox,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings2,
  X,
  Undo2,
  ShieldCheck,
} from 'lucide-react'
import { Modal } from './parts'
import { VideoAdmin, type Feed } from './VideoAdmin'
import type { Project } from './model'
import { link } from './model'
import './admin.css'

type Settings = { hours: number; versions: boolean; games: boolean }
type Source = {
  id: string
  name: string
  repo: string
  kind: string
  file?: string
  enabled: boolean
  stamp: string
  okAt: string
  error?: string
  latest?: string
  preview?: boolean
  history?: number
  count?: number
  removed?: number
  cached?: boolean
}
type Edit = {
  id: string
  title: string
  original: string
  english: string
  art: string | null
  artSource?: string
  otherTitles?: string[]
  system: string
  aliases: string
  hidden: boolean
  count: number
}
type Change = {
  id: number
  source: string
  title: string
  before: string
  version: string
  state: string
  type: string
  date: string
  note: string
  url: string
  pre?: boolean
}
type Detail = {
  id: string
  error?: string
  pending?: number
  published?: number
  history?: number
  count?: number
  cached?: boolean
}
type Run = { id: number; trigger: string; stamp: string; finish?: string; details: Detail[] }
type Panel = {
  bili: Feed
  discovery: DiscoveryData
  settings: Settings
  nextAt: string | null
  releases: number
  commits: number
  total: number
  sources: Source[]
  games: Edit[]
  changes: Change[]
  runs: Run[]
  progress: null | { done: number; total: number; current: string }
}
const tabs = ['变更审核', '跟踪项目', '游戏管理', '采集记录', 'B 站管理', '新作发现']
const phases: Record<string, string> = {
  pending: '待审核',
  published: '已发布',
  ignored: '已忽略',
  reverted: '已撤回',
}
const types: Record<string, string> = { release: '版本更新', game: '新增适配', support: '适配变更' }
const fmt = (time?: string | null) =>
  time
    ? new Date(time).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '尚未检查'
const keyName = 'duoplay-admin-session'
async function call(path = '', body?: unknown) {
  const token = sessionStorage.getItem(keyName)
  const res = await fetch('/api/admin' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-DuoPlay-Admin': '1',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const obj = await res.json()
  if (res.status === 401) throw Error('key')
  if (!res.ok) throw Error(obj.error || '无法访问管理后台')
  return obj
}
function FilterText({ hint, text, onText }: { hint: string; text: string; onText: (t: string) => void }) {
  return (
    <label className="input">
      <Search size={16} />
      <input
        type="search"
        placeholder={hint}
        aria-label={hint}
        value={text}
        onChange={(e) => onText(e.currentTarget.value)}
      />
    </label>
  )
}
function CheckButton({
  label,
  enabled,
  change,
}: {
  label: string
  enabled: boolean
  change: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      className="admin-switch"
      onClick={() => change(!enabled)}
    >
      <span />
    </button>
  )
}
export function Admin({ projects }: { projects: Project[] }) {
  const [data, setData] = useState<Panel>()
  const [section, tab] = useState(
      () =>
        (({ games: 2, covers: 2, bili: 4, discovery: 5 }) as Record<string, number>)[
          new URLSearchParams(location.hash.split('?')[1]).get('tab') || ''
        ] || 0,
    ),
    [missingOnly, setMissingOnly] = useState(
      () => new URLSearchParams(location.hash.split('?')[1]).get('tab') === 'covers',
    ),
    [phase, status] = useState('pending'),
    [keyword, query] = useState(''),
    [page, flip] = useState(0)
  const [error, problem] = useState(''),
    [notice, tell] = useState(''),
    [busy, lock] = useState(false)
  const [setting, settings] = useState<Settings | null>(null),
    [editing, edit] = useState<Edit | null>(null),
    [confirm, decision] = useState<{ action: string; item: Change } | null>(null)
  const [pass, typePass] = useState('')
  const req = useRef(0)
  async function load() {
    const id = ++req.current
    try {
      const v = await call()
      if (id === req.current) {
        setData(v)
        problem('')
      }
    } catch (e) {
      if (id === req.current) problem((e as Error).message)
    }
  }
  useEffect(() => {
    void load()
    return () => {
      req.current++
    }
  }, [])
  useEffect(() => {
    if (error === 'key') return
    const timer = window.setInterval(
      () => {
        if (!document.hidden) void load()
      },
      data?.progress || data?.bili.running || data?.discovery.current ? 1500 : 30000,
    )
    return () => clearInterval(timer)
  }, [!!data?.progress, !!data?.bili.running, !!data?.discovery.current, error])
  useEffect(() => {
    if (notice) {
      const id = window.setTimeout(() => tell(''), 2600)
      return () => clearTimeout(id)
    }
  }, [notice])
  async function act(path: string, body: unknown, message: string) {
    if (busy) return
    lock(true)
    try {
      await call('/' + path, body)
      edit(null)
      decision(null)
      settings(null)
      await load()
      tell(message)
    } catch (e) {
      edit(null)
      decision(null)
      settings(null)
      problem((e as Error).message)
    } finally {
      lock(false)
    }
  }
  function select(next: number) {
    tab(next)
    window.history.replaceState(
      null,
      '',
      next === 5
        ? '#/admin?tab=discovery'
        : next === 4
          ? '#/admin?tab=bili'
          : next === 2
            ? '#/admin?tab=games'
            : '#/admin',
    )
    setMissingOnly(false)
    query('')
    flip(0)
  }
  if (error === 'key')
    return (
      <div className="wrap inner admin">
        <h1>管理后台</h1>
        <form
          className="access"
          onSubmit={(e) => {
            e.preventDefault()
            sessionStorage.setItem(keyName, pass)
            void load()
          }}
        >
          <p>此服务已开启密钥保护，请输入管理密钥。</p>
          <input
            type="password"
            aria-label="管理密钥"
            value={pass}
            onChange={(e) => typePass(e.target.value)}
          />
          <button className="primary">进入后台</button>
        </form>
      </div>
    )
  if (!data)
    return (
      <div className="status">
        {error ? (
          <>
            <p>{error}</p>
            <button className="primary" onClick={load}>
              重试
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
    )
  const active = data.sources.filter((s) => s.enabled)
  const pending = data.changes.filter((x) => x.state === 'pending')
  const alerts = data.sources.filter((s) => s.error || s.removed)
  const sources = data.sources.filter((s) =>
    (s.name + ' ' + s.repo).toLowerCase().includes(keyword.trim().toLowerCase()),
  )
  const changes = data.changes.filter((c) => c.state === phase)
  const matches = data.games.filter(
    (g) =>
      (!missingOnly || !g.art) &&
      [g.title, g.english, g.system, g.aliases, ...(g.otherTitles || [])]
        .join(' ')
        .toLowerCase()
        .includes(keyword.trim().toLowerCase()),
  )
  const src = (id: string) => data.sources.find((s) => s.id === id)
  const buttonText: Record<string, string> = {
    publish: '发布',
    ignore: '忽略',
    undo: '撤回',
    reopen: '重新审核',
  }
  function review(item: Change, action: string) {
    return act('review', { id: item.id, action }, '已完成' + buttonText[action])
  }
  return (
    <div className="wrap inner admin">
      <div className="admin-title">
        <div>
          <h1>管理后台</h1>
          <p>
            <ShieldCheck size={16} />
            仅本机访问 <i />{' '}
            {data.settings.hours
              ? '每 ' + data.settings.hours + ' 小时检查，下次 ' + fmt(data.nextAt)
              : '已关闭定时采集'}
          </p>
        </div>
        <div className="admin-tools">
          <button className="secondary" onClick={() => settings(data.settings)}>
            <Settings2 size={17} />
            采集设置
          </button>
          <button
            className="primary"
            disabled={busy || !!data.progress || !active.length}
            onClick={() => act('sync', {}, '已启动全量检查')}
          >
            <RefreshCw size={16} className={data.progress ? 'spin' : ''} />
            {data.progress ? '正在采集' : '检查 GitHub'}
          </button>
        </div>
      </div>
      {data.progress && (
        <div className="job-progress" role="status">
          <b>{data.progress.current}</b>
          <progress max={data.progress.total} value={data.progress.done} />
          {data.progress.done} / {data.progress.total}
        </div>
      )}
      {error && (
        <p role="alert" className="am-error">
          {error}
        </p>
      )}
      <div className="metrics">
        {[
          [<Database size={19} />, '跟踪仓库', active.length, '共 ' + data.sources.length + ' 个', 1],
          [<FileClock size={19} />, '历史版本', data.releases, '另有 ' + data.commits + ' 条提交', 3],
          [<Inbox size={19} />, '待审核', pending.length, '条变更', 0],
          [<Gamepad2 size={20} />, '公开游戏', data.total, '共 ' + data.games.length + ' 个条目', 2],
        ].map(([icon, label, num, txt, target], i) => (
          <button
            key={i}
            onClick={() => {
              select(Number(target))
              status('pending')
            }}
          >
            <span>
              {icon}
              {label}
            </span>
            <strong>{Number(num).toLocaleString('en-US')}</strong>
            <small>{txt}</small>
          </button>
        ))}
      </div>
      {alerts.length > 0 && (
        <button className="am-error" onClick={() => select(1)}>
          {alerts.length} 个仓库需要检查，原有适配仍保留。查看跟踪项目 <ArrowUpRight size={14} />
        </button>
      )}
      <div className="panel-tabs">
        {tabs.map((t, i) => (
          <button key={t} aria-pressed={section === i} onClick={() => select(i)}>
            {t}
            {i === 0 && !!pending.length && <em>{pending.length}</em>}
            {i === 5 && data.discovery.items.some((x) => x.state === 'pending') && (
              <em>{data.discovery.items.filter((x) => x.state === 'pending').length}</em>
            )}
            {i === 4 && data.bili.items.some((v) => v.state === 'pending') && (
              <em>{data.bili.items.filter((v) => v.state === 'pending').length}</em>
            )}
          </button>
        ))}
      </div>
      {section === 5 && (
        <Discovery
          data={data.discovery}
          works={data.games}
          send={call}
          refresh={load}
          otherTask={!!data.bili.running}
        />
      )}
      {section === 4 && (
        <VideoAdmin data={data.bili} items={data.games} projects={projects} send={call} refresh={load} />
      )}
      {section === 0 && (
        <>
          <div className="filters-bar">
            {Object.entries(phases).map(([key, value]) => (
              <button aria-pressed={phase === key} onClick={() => status(key)} key={key}>
                {value}
              </button>
            ))}
          </div>
          {!changes.length && (
            <div className="empty">
              <CircleCheck size={35} />
              <b>暂无{phases[phase]}的变更</b>
            </div>
          )}
          {changes.map((c) => (
            <article className="change-card" key={c.id}>
              <div className="change-title">
                <span>{types[c.type]}</span>
                {c.pre && <span className="test-version">预发布</span>}
                <small>
                  {src(c.source)?.name} · {c.date}
                </small>
              </div>
              <h3>{c.title}</h3>
              {c.version && (
                <p className="diff">
                  {c.before && <>{c.before}　→　</>}
                  <b>{c.version}</b>
                </p>
              )}
              {c.note && <p className="change-description">{c.note}</p>}
              <div className="change-bottom">
                <a target="_blank" rel="noreferrer" href={c.url}>
                  GitHub 原文 <ArrowUpRight size={14} />
                </a>
                <div>
                  {phase === 'pending' ? (
                    <>
                      <button className="secondary" disabled={busy} onClick={() => review(c, 'ignore')}>
                        忽略
                      </button>
                      <button className="primary" onClick={() => decision({ item: c, action: 'publish' })}>
                        <Check size={16} />
                        审核发布
                      </button>
                    </>
                  ) : phase === 'published' ? (
                    <button className="secondary" onClick={() => decision({ item: c, action: 'undo' })}>
                      <Undo2 size={15} />
                      撤回
                    </button>
                  ) : (
                    <button className="secondary" onClick={() => review(c, 'reopen')}>
                      重新审核
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </>
      )}
      {section === 1 && (
        <>
          <div className="filters-bar">
            <FilterText text={keyword} onText={query} hint="搜索仓库或项目" />
            <small>{sources.length} 个仓库</small>
          </div>
          <div className="am-list">
            {sources.map((s) => (
              <article className="source-row" key={s.id}>
                <div className="source-name">
                  <a href={'https://github.com/' + s.repo} target="_blank" rel="noreferrer">
                    {s.name}
                    <ExternalLink size={13} />
                  </a>
                  <small>{s.repo}</small>
                </div>
                <div>
                  <b>{s.kind === 'bundle' ? '按包跟踪' : s.latest || '暂无版本'}</b>
                  <small>
                    {s.history ?? 0} 条发布{s.file ? ' · ' + (s.count ?? '—') + ' 条适配' : ''}
                  </small>
                </div>
                <div>
                  <b className={s.error ? 'warning' : s.enabled ? 'ok' : ''}>
                    {s.error
                      ? '部分失败'
                      : !s.enabled
                        ? '已暂停'
                        : s.cached
                          ? '近期缓存'
                          : s.okAt
                            ? '已检查'
                            : '等待采集'}
                  </b>
                  <small>{fmt(s.stamp)}</small>
                </div>
                <div className="source-buttons">
                  <button
                    className="link-button"
                    disabled={busy || !!data.progress}
                    onClick={() => act('sync', { id: s.id }, '已启动单独检查')}
                  >
                    <RefreshCw size={14} />
                    检查
                  </button>
                  <button
                    className="circle"
                    disabled={busy || !!data.progress}
                    aria-label={(s.enabled ? '暂停 ' : '恢复 ') + s.name}
                    title={s.enabled ? '暂停跟踪' : '恢复跟踪'}
                    onClick={() =>
                      act(
                        'source',
                        { id: s.id, enabled: !s.enabled },
                        s.enabled ? '已暂停跟踪' : '已恢复跟踪',
                      )
                    }
                  >
                    {s.enabled ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                </div>
                {(s.error || !!s.removed) && (
                  <small className="warning">
                    {s.error || '上游清单减少 ' + s.removed + ' 项，本站未自动下架。'}
                  </small>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {section === 2 && (
        <>
          <div className="filters-bar art-filters">
            <FilterText
              text={keyword}
              onText={(v) => {
                query(v)
                flip(0)
              }}
              hint="搜索名称、平台或自定义别名"
            />
            <button
              type="button"
              aria-pressed={missingOnly}
              onClick={() => {
                window.history.replaceState(
                  null,
                  '',
                  missingOnly ? '#/admin?tab=games' : '#/admin?tab=covers',
                )
                setMissingOnly(!missingOnly)
                flip(0)
              }}
            >
              缺封面 {data.games.filter((g) => !g.art).length}
            </button>
            {data.games.some((g) => g.artSource && !g.hidden) && (
              <a className="link-button" href={link('library', { art: 'youdian' })}>
                查看游典封面 <ArrowUpRight size={14} />
              </a>
            )}
            <small>共 {matches.length} 项</small>
          </div>
          <div className="am-list">
            {matches.slice(page * 18, page * 18 + 18).map((g) => (
              <article key={g.id} className="game-row">
                {g.art ? (
                  <img src={g.art} className={g.artSource ? 'boxart' : undefined} loading="lazy" alt="" />
                ) : (
                  <span>
                    <Gamepad2 size={22} />
                  </span>
                )}
                <div>
                  <b>{g.title}</b>
                  <small>
                    {g.system} · {g.count} 个适配方案
                  </small>
                  {(!g.art || g.artSource) && (
                    <a
                      className="cover-source"
                      target="_blank"
                      rel="noreferrer"
                      href={
                        g.artSource ||
                        'https://db.youdian.games/search?q=' + encodeURIComponent(g.english || g.title)
                      }
                    >
                      {g.artSource ? '游典图鉴' : '去游典找封面'} <ArrowUpRight size={13} />
                    </a>
                  )}
                </div>
                {g.hidden ? (
                  <small className="warning">已隐藏</small>
                ) : (
                  <a className="link-button" href={link('library', { game: g.id })}>
                    查看
                    <ArrowUpRight size={14} />
                  </a>
                )}
                <button className="secondary" onClick={() => edit(g)}>
                  编辑
                </button>
              </article>
            ))}
          </div>
          {matches.length > 18 && (
            <div className="pagination">
              <button
                disabled={page === 0}
                onClick={() => {
                  flip(page - 1)
                  window.scrollTo(0, 0)
                }}
              >
                上一页
              </button>
              {page + 1} / {Math.ceil(matches.length / 18)}
              <button
                disabled={18 * (page + 1) >= matches.length}
                onClick={() => {
                  flip(page + 1)
                  window.scrollTo(0, 0)
                }}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
      {section === 3 && (
        <div className="jobs">
          {data.runs.length === 0 && <div className="empty">还没有采集记录</div>}
          {data.runs.map((r) => {
            const sum = (k: 'pending' | 'published' | 'history') =>
              r.details.reduce((n, s) => n + Number(s[k] || 0), 0)
            const fail = r.details.filter((d) => d.error).length
            return (
              <details key={r.id}>
                <summary>
                  <Clock3 size={19} />
                  <div>
                    <b>
                      {r.trigger} · {fmt(r.stamp)}
                    </b>
                    <small>
                      {r.details.length} 个仓库 · 新收录 {sum('history')} 个版本 · 发布 {sum('published')} 条
                      · 待审核 {sum('pending')} 条
                    </small>
                  </div>
                  <span className={fail ? 'warning' : 'ok'}>
                    {!r.finish
                      ? '进行中'
                      : fail
                        ? fail + ' 个异常'
                        : r.trigger.includes('中断')
                          ? '已中断'
                          : '完成'}
                  </span>
                  <ChevronDown size={17} />
                </summary>
                {r.details.map((d) => (
                  <div className="job-info" key={d.id}>
                    {src(d.id)?.name}
                    <small>
                      {d.error ||
                        (d.cached ? '复用缓存 · ' : '') +
                          '新增 ' +
                          d.history +
                          ' 个版本' +
                          (d.count ? ' · 解析 ' + d.count + ' 项' : '')}
                    </small>
                  </div>
                ))}
              </details>
            )
          })}
        </div>
      )}
      {setting && (
        <Modal close={() => settings(null)} label="采集设置">
          <div className="am-form">
            <button className="circle dismiss" onClick={() => settings(null)} aria-label="关闭">
              <X size={18} />
            </button>
            <h2>采集设置</h2>
            <p>服务运行期间按周期检查 GitHub、B 站及启用的新作发现来源。B 站新稿件需单独审核。</p>
            <label>
              采集周期
              <select
                value={setting.hours}
                onChange={(e) => settings({ ...setting, hours: +e.target.value })}
              >
                {[1, 3, 6, 12, 24, 0].map((h) => (
                  <option key={h} value={h}>
                    {h ? '每 ' + h + ' 小时' : '仅手动'}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-line">
              自动发布稳定版更新
              <CheckButton
                label="自动发布稳定版更新"
                enabled={setting.versions}
                change={(v) => settings({ ...setting, versions: v })}
              />
            </div>
            <div className="form-line">
              自动发布新增适配
              <CheckButton
                label="自动发布新增适配"
                enabled={setting.games}
                change={(v) => settings({ ...setting, games: v })}
              />
            </div>
            <p>
              关闭后，新变更进入审核队列。预发布版和无法确认的变更仍需审核。未配置 GitHub
              令牌时，全量检查会复用 55 分钟内的数据，单独检查会直接请求 GitHub。
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => act('settings', setting, '采集设置已保存')}
            >
              保存设置
            </button>
          </div>
        </Modal>
      )}
      {editing && (
        <Modal close={() => edit(null)} label="编辑游戏">
          <div className="am-form">
            <button className="circle dismiss" onClick={() => edit(null)} aria-label="关闭">
              <X size={18} />
            </button>
            <h2>编辑游戏</h2>
            <p>
              {editing.system} · {editing.english}
            </p>
            <label>
              显示名称
              <input
                maxLength={150}
                value={editing.title}
                placeholder={editing.original}
                onChange={(e) => edit({ ...editing, title: e.target.value })}
              />
            </label>
            <label>
              附加搜索别名
              <input
                maxLength={350}
                placeholder="可用空格分隔"
                value={editing.aliases}
                onChange={(e) => edit({ ...editing, aliases: e.target.value })}
              />
            </label>
            <div className="form-line">
              {editing.hidden ? <EyeOff size={16} /> : <Eye size={16} />}在前台展示
              <CheckButton
                label="在前台展示"
                enabled={!editing.hidden}
                change={(v) => edit({ ...editing, hidden: !v })}
              />
            </div>
            <p>仅影响本站展示。自动采集会继续保留这些设置。清空名称可恢复原名。</p>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                act(
                  'edit',
                  { ...editing, title: editing.title === editing.original ? '' : editing.title },
                  '游戏资料已保存',
                )
              }
            >
              保存修改
            </button>
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal label="确认变更" close={() => decision(null)}>
          <div className="am-form">
            <h2>{buttonText[confirm.action]}这条变更？</h2>
            <p>
              {confirm.item.title} · {confirm.item.version}
            </p>
            <p>
              {confirm.action === 'undo'
                ? '恢复为此次发布前的内容。历史发布记录会保留。'
                : '这条变更会立即在本地游戏库生效。'}
              {confirm.item.pre && confirm.action === 'publish' ? '请注意，这是预发布版本。' : ''}
            </p>
            <div className="admin-tools">
              <button className="secondary" onClick={() => decision(null)}>
                取消
              </button>
              <button
                disabled={busy}
                className="primary"
                onClick={() => review(confirm.item, confirm.action)}
              >
                确认{buttonText[confirm.action]}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {notice && (
        <span className="toast" role="status">
          {notice}
        </span>
      )}
    </div>
  )
}
