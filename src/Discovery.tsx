import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  RefreshCw,
  ScanSearch,
  Search,
  Settings2,
  TvMinimalPlay,
  Undo2,
  X,
} from 'lucide-react'
import { Modal, Github } from './parts'
import { link } from './model'
import './discovery.css'

type Network = 'github' | 'bilibili'
type View = 'pending' | 'ignored' | 'published'
type Candidate = {
  created?: string
  proposal?: string
  related?: number
  key: string
  state: View
  provider: Network
  title: string
  description?: string
  author: string
  seen: number
  at: string
  repo?: string
  bv?: string
  tag?: string
  url: string
  release?: string
  stars?: number
  preview?: boolean
  fork?: boolean
  reasons: string[]
  word: string
  game?: string
  suggested?: string
  display?: string
  videoOnly?: boolean
  note?: string
}
type Options = {
  enabled: boolean
  days: number
  github: boolean
  bilibili: boolean
  githubWords: string[]
  biliWords: string[]
}
type Counts = { scanned: number; queries: number; checked: number; added: number; confirmed: number }
type Run = {
  started: number
  finished?: number
  trigger: string
  days: number
  github: Counts
  bilibili: Counts
  errors: string[]
  githubWords: string[]
  biliWords: string[]
}
export type DiscoveryData = {
  settings: Options
  current: { label: string; job: Run } | null
  items: Candidate[]
  runs: Run[]
  nextAt?: string
}
type Work = {
  id: string
  title: string
  english: string
  system: string
  original: string
  otherTitles?: string[]
}
type Response = (path: string, value: unknown) => Promise<unknown>
const labels = { pending: '待核对', published: '已收录', ignored: '已忽略' }
const fmt = (d: string | number) =>
  new Date(d).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
const longDate = (v: string) =>
  new Date(v)
    .toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
    .replaceAll('/', '.')
const dateTitle = (v: Candidate) => (v.provider === 'bilibili' ? '投稿' : v.tag ? '发布页更新' : '仓库创建')
function counts(v: Run) {
  return (
    'GitHub 检索 ' +
    v.github.scanned +
    ' 项，核对 ' +
    v.github.checked +
    ' 个仓库，新增 ' +
    v.github.added +
    ' 条。B 站检索 ' +
    v.bilibili.scanned +
    ' 项，核对 ' +
    v.bilibili.checked +
    ' 个视频，新增 ' +
    v.bilibili.added +
    ' 条。'
  )
}

function Review({
  item,
  works,
  save,
  close,
  busy,
  error,
}: {
  item: Candidate
  works: Work[]
  save: Response
  close: () => void
  busy: boolean
  error: string
}) {
  const bili = item.provider === 'bilibili'
  const suggested = works.find((x) => x.id === item.suggested)
  const name =
    item.proposal ||
    item.title.match(/《([^》]+)》/)?.[1] ||
    item.title
      .replace(/[\-_]+/g, ' ')
      .trim()
      .slice(0, 75)
  const [work, pick] = useState<Work | undefined>(suggested)
  const [mode, setMode] = useState(suggested ? 'match' : 'create')
  const [word, search] = useState(''),
    [title, setTitle] = useState(name)
  const [platform, setPlatform] = useState(suggested?.system || '')
  const [edition, setEdition] = useState(item.title.slice(0, 95)),
    [feature, describe] = useState((item.description || '').slice(0, 360))
  const [note, annotate] = useState(''),
    [github, setRepo] = useState(''),
    [version, setVersion] = useState('')
  const query = word.trim().toLowerCase()
  const list = works
    .filter(
      (x) =>
        query &&
        [x.title, x.english, x.original, ...(x.otherTitles || [])].join(' ').toLowerCase().includes(query),
    )
    .slice(0, 10)
  const ready =
    !!(mode === 'match' ? work : title.trim()) && !!platform.trim() && !!edition.trim() && !!feature.trim()
  return (
    <Modal close={close} label="核对新作品">
      <form
        className="am-form discovery-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready)
            void save('review', {
              key: item.key,
              action: 'publish',
              gameId: mode === 'match' ? work?.id : '',
              title,
              platform,
              name: edition,
              feature,
              note,
              github,
              version,
            })
        }}
      >
        <button type="button" className="circle dismiss" onClick={close} aria-label="关闭">
          <X size={17} />
        </button>
        <h2>核对新作品</h2>
        <a className="discover-link" href={item.release || item.url} target="_blank" rel="noreferrer">
          {item.repo || item.title} <ArrowUpRight size={15} />
        </a>
        <p>
          {bili
            ? '核实这是 UP 主自己的适配。实机体验和教程可在 B 站管理中单独收录为视频。'
            : item.tag
              ? '确认适配内容后，发布到本地游戏库并持续跟踪该仓库。'
              : '还未查到近期版本，请先确认仓库有可用的游戏适配。'}
        </p>
        <div className="found-tabs">
          {[
            ['match', '关联已有游戏'],
            ['create', '新建游戏'],
          ].map(([k, v]) => (
            <button type="button" key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
              {v}
            </button>
          ))}
        </div>
        {mode === 'match' ? (
          <>
            {work && (
              <div className="picked-game">
                <Check size={15} />
                {work.title} · {work.system}
                <button type="button" aria-label="取消关联" onClick={() => pick(undefined)}>
                  <X size={16} />
                </button>
              </div>
            )}
            <input
              value={word}
              aria-label="查找现有游戏"
              placeholder="输入游戏中文或英文名"
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <div className="b-chips">
                {list.length ? (
                  list.map((g) => (
                    <button
                      type="button"
                      key={g.id}
                      onClick={() => {
                        pick(g)
                        setPlatform(g.system)
                        search('')
                      }}
                    >
                      {g.title} · {g.system}
                    </button>
                  ))
                ) : (
                  <small>没有找到匹配项，可以新建游戏。</small>
                )}
              </div>
            )}
          </>
        ) : (
          <label>
            游戏名称
            <input value={title} maxLength={80} required onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
        <div className="b-cols">
          <label>
            原作平台
            <input
              value={platform}
              placeholder="例如 PC、GBA"
              required
              maxLength={28}
              onChange={(e) => setPlatform(e.target.value)}
            />
          </label>
          <label>
            适配名称
            <input value={edition} required maxLength={95} onChange={(e) => setEdition(e.target.value)} />
          </label>
        </div>
        <label>
          下屏功能
          <textarea
            maxLength={360}
            rows={3}
            value={feature}
            required
            onChange={(e) => describe(e.target.value)}
            placeholder="下屏显示什么，支持哪些操作？"
          />
        </label>
        <label>
          运行要求（可选）
          <input
            value={note}
            maxLength={320}
            onChange={(e) => annotate(e.target.value)}
            placeholder="原作版本、运行环境或机型限制"
          />
        </label>
        {bili && (
          <>
            <label>
              作者的 GitHub 仓库（可选）
              <input
                value={github}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="留空时指向 B 站原视频"
              />
            </label>
            <label>
              版本号（可选）
              <input value={version} onChange={(e) => setVersion(e.target.value.replace(/^v/i, ''))} />
            </label>
          </>
        )}
        {error && (
          <p className="am-error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy || !ready} type="submit" className="primary">
          {busy ? '正在保存' : '确认收录'}
        </button>
      </form>
    </Modal>
  )
}

function Switch({ value, label, toggle }: { value: boolean; label: string; toggle: () => void }) {
  return (
    <div className="form-line">
      {label}
      <button
        type="button"
        role="switch"
        aria-label={label}
        className="admin-switch"
        aria-checked={value}
        onClick={toggle}
      >
        <span />
      </button>
    </div>
  )
}
export function Discovery({
  data,
  works,
  send,
  refresh,
  otherTask,
}: {
  data: DiscoveryData
  works: Work[]
  send: Response
  refresh: () => Promise<void>
  otherTask: boolean
}) {
  const [state, filter] = useState<View>('pending'),
    [network, source] = useState(''),
    [term, search] = useState('')
  const [active, choose] = useState<Candidate | null>(null)
  const [config, configure] = useState<Options | null>(null)
  const [notice, tell] = useState(''),
    [err, problem] = useState(''),
    [busy, setBusy] = useState(false)
  const [limit, show] = useState(18)
  const [showType, subset] = useState('')
  const current = data.current,
    latest = current?.job || data.runs[0]
  const list = data.items.filter(
    (v) =>
      (!showType ||
        (showType === 'verified' && (v.tag || v.bv)) ||
        (showType === 'new' && v.tag && v.reasons.includes('近期新仓')) ||
        (showType === 'known' && v.suggested) ||
        (showType === 'unverified' && v.repo && !v.tag) ||
        (showType === 'author' && v.bv && v.reasons.includes('库外 UP 主'))) &&
      v.state === state &&
      (!network || v.provider === network) &&
      [v.repo, v.author, v.title, v.proposal, v.description, v.bv, v.word, v.display]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
  )
  useEffect(() => show(18), [network, term, state, showType])
  async function act(path: string, body: unknown) {
    if (busy) return
    setBusy(true)
    problem('')
    tell('')
    try {
      await send('/discovery/' + path, body)
      await refresh()
      choose(null)
      configure(null)
      tell(path === 'run' ? '已启动双平台搜索' : path === 'config' ? '发现设置已保存' : '已更新收录状态')
    } catch (e) {
      problem((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function close() {
    choose(null)
    configure(null)
    problem('')
  }
  const pending = data.items.filter((x) => x.state === 'pending')
  return (
    <section className="discovery">
      <div className="b-over">
        <div>
          <h3>新作发现</h3>
          <p>
            近 {data.settings.days} 天 · {data.nextAt ? '下次搜索 ' + fmt(data.nextAt) : '定时发现已暂停'} ·
            新作品经核对后收录
          </p>
        </div>
        <div className="admin-tools">
          <button
            className="secondary"
            onClick={() => {
              problem('')
              configure(data.settings)
            }}
          >
            <Settings2 size={16} />
            发现设置
          </button>
          <button
            className="primary"
            title={otherTask ? 'B 站正在采集，完成后可搜索' : ''}
            disabled={busy || !!current || otherTask}
            onClick={() => act('run', {})}
          >
            {current ? <RefreshCw className="spin" size={16} /> : <ScanSearch size={17} />}{' '}
            {current ? '搜索中' : '搜索新作'}
          </button>
        </div>
      </div>
      <div className="discovery-stats">
        {(['github', 'bilibili'] as const).map((k) => (
          <button
            key={k}
            aria-pressed={network === k}
            onClick={() => {
              source(network === k ? '' : k)
              subset('')
            }}
          >
            <span className={'source-dot ' + k}>
              {k === 'github' ? <Github width={20} /> : <TvMinimalPlay size={21} />}
            </span>
            <span>
              <b>{k === 'github' ? 'GitHub' : '哔哩哔哩'}</b>
              <small>
                {data.settings[k]
                  ? '待核对 ' + pending.filter((x) => x.provider === k).length + ' 条'
                  : '已暂停'}
              </small>
            </span>
            {network === k && <Check size={16} />}
          </button>
        ))}
      </div>
      {current && (
        <div className="job-progress" role="status">
          <RefreshCw className="spin" size={15} />
          {current.label} · 已新增 {current.job.github.added + current.job.bilibili.added} 条
        </div>
      )}
      {latest && (
        <details className="b-runs">
          <summary>
            {current ? '本轮搜索' : '最近搜索 ' + fmt(latest.started)} · {counts(latest)}
            {latest.errors.length ? ' ' + latest.errors.length + ' 条异常' : ''}
          </summary>
          {data.runs.map((r) => (
            <div key={r.started}>
              <b>
                {r.trigger} · {fmt(r.started)}
              </b>
              　{counts(r)}
              <p>关键词　{[...r.githubWords, ...r.biliWords].join(' / ')}</p>
              {r.errors.map((e, i) => (
                <small key={i} className="warning">
                  {e}
                </small>
              ))}
            </div>
          ))}
        </details>
      )}
      {notice && (
        <div role="status" className="b-notice">
          {notice}
        </div>
      )}
      {err && !active && !config && (
        <p role="alert" className="am-error">
          {err}
        </p>
      )}
      <div className="filters-bar">
        {(['pending', 'published', 'ignored'] as const).map((k) => (
          <button key={k} aria-pressed={k === state} onClick={() => filter(k)}>
            {labels[k]}{' '}
            {data.items.filter((x) => x.state === k && (!network || x.provider === network)).length}
          </button>
        ))}
        <select
          aria-label="线索类型"
          className="discover-mode"
          value={showType}
          onChange={(e) => subset(e.target.value)}
        >
          <option value="">全部线索</option>
          <option value="verified">发布记录或原稿</option>
          {network !== 'bilibili' && <option value="new">新仓且有发布</option>}
          {network !== 'github' && <option value="author">库外 UP 主</option>}
          <option value="known">可能是已有游戏</option>
          {network !== 'bilibili' && <option value="unverified">仅新建仓库</option>}
        </select>
        <label className="input">
          <Search size={16} />
          <input
            type="search"
            placeholder="搜索作品、仓库、作者"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {!list.length && (
        <div className="empty">
          <ScanSearch size={30} />
          <b>暂无匹配的新作品</b>
          <p>可以切换来源或调整搜索词。</p>
        </div>
      )}
      <div className="new-entries">
        {list.slice(0, limit).map((v) => {
          const match = works.find((g) => g.id === (v.game || v.suggested))
          return (
            <article className="new-entry" key={v.key}>
              <div className="new-title">
                <span className={'source-dot ' + v.provider}>
                  {v.provider === 'github' ? <Github /> : <TvMinimalPlay size={18} />}
                </span>
                <a href={v.url} target="_blank" rel="noreferrer">
                  <b>
                    {v.proposal || v.title} <ArrowUpRight size={15} />
                  </b>
                  <small>
                    {v.provider === 'github' ? v.repo : v.author}
                    {v.fork ? ' · 派生仓库' : ''}
                  </small>
                </a>
                <div>
                  <small>{dateTitle(v)}</small>
                  <time>{longDate(v.at)}</time>
                </div>
              </div>
              {v.repo && v.created && (
                <div className="discover-meta">
                  建仓于 {longDate(v.created)} · {v.stars || 0} Star
                </div>
              )}
              <div className="found-badges">
                {v.tag && (
                  <a href={v.release} rel="noreferrer" target="_blank">
                    {v.tag} ↗
                  </a>
                )}
                {v.reasons.map((t) => (
                  <span key={t}>{t}</span>
                ))}
                {v.related ? <span>可能同作 · 另 {v.related} 条</span> : null}
              </div>
              {v.bv && v.proposal && <p>{v.title}</p>}
              {v.description && <p>{v.description}</p>}
              {v.note && (
                <details>
                  <summary>
                    发布说明 <ChevronDown size={13} />
                  </summary>
                  <p>{v.note}</p>
                </details>
              )}
              <div className="new-end">
                <small>
                  {match
                    ? (v.state === 'published' ? '已关联 ' : '可能对应 ') + match.title
                    : '命中 ' + v.word}
                </small>
                {v.state === 'pending' ? (
                  <div className="admin-tools">
                    <button disabled={busy} onClick={() => act('review', { action: 'ignore', key: v.key })}>
                      忽略
                    </button>
                    <button
                      className="secondary"
                      onClick={() => {
                        problem('')
                        choose(v)
                      }}
                    >
                      核对收录
                    </button>
                  </div>
                ) : (
                  <div className="admin-tools">
                    {v.state === 'published' && v.game && (
                      <a className="link-button" href={link('library', { game: v.game })}>
                        查看
                      </a>
                    )}
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (
                          v.state !== 'published' ||
                          window.confirm('撤回该方案并重新审核？本地版本记录会保留。')
                        )
                          void act('review', { action: 'reopen', key: v.key })
                      }}
                    >
                      <Undo2 size={14} />
                      重新审核
                    </button>
                  </div>
                )}
              </div>
            </article>
          )
        })}
      </div>
      {list.length > limit && (
        <div className="v-more">
          <button className="secondary" onClick={() => show(limit + 18)}>
            显示更多
          </button>
        </div>
      )}
      {active && <Review item={active} works={works} save={act} close={close} busy={busy} error={err} />}
      {config && (
        <Modal label="发现设置" close={close}>
          <div className="am-form discovery-form">
            <button aria-label="关闭" className="circle dismiss" onClick={close}>
              <X size={18} />
            </button>
            <h2>发现设置</h2>
            <p>与全站采集周期同步。搜索全站公开信息，无需预先添加仓库或关注 UP 主。</p>
            <Switch
              label="自动发现新作"
              value={config.enabled}
              toggle={() => configure({ ...config, enabled: !config.enabled })}
            />
            <label>
              时间范围
              <select
                value={config.days}
                onChange={(e) => configure({ ...config, days: Number(e.target.value) })}
              >
                {[7, 14, 30, 60, 90].map((d) => (
                  <option key={d} value={d}>
                    最近 {d} 天
                  </option>
                ))}
              </select>
            </label>
            <Switch
              label="GitHub 仓库搜索"
              value={config.github}
              toggle={() => configure({ ...config, github: !config.github })}
            />
            <label>
              GitHub 关键词 · 每行一组
              <textarea
                rows={5}
                value={config.githubWords.join('\n')}
                onChange={(e) => configure({ ...config, githubWords: e.target.value.split('\n') })}
              />
            </label>
            <Switch
              label="B 站全站搜索"
              value={config.bilibili}
              toggle={() => configure({ ...config, bilibili: !config.bilibili })}
            />
            <label>
              B 站关键词 · 每行一组
              <textarea
                rows={5}
                value={config.biliWords.join('\n')}
                onChange={(e) => configure({ ...config, biliWords: e.target.value.split('\n') })}
              />
            </label>
            <p>
              每轮每个平台轮换至多 6 组关键词。GitHub 区分近期发布记录与仅新建仓库，B
              站以原稿发布日期为准。搜索结果受公开索引和访问频率限制。
            </p>
            {err && <p className="am-error">{err}</p>}
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                act('config', {
                  ...config,
                  githubWords: config.githubWords.filter((x) => x.trim()),
                  biliWords: config.biliWords.filter((x) => x.trim()),
                })
              }
            >
              保存设置
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
