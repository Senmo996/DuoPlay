import { useState } from 'react'
import { ArrowUpRight, Check, Plus, RefreshCw, Search, Settings2, X } from 'lucide-react'
import { Modal } from './parts'
import { kinds, contains, original, Poster, dateCN } from './Videos'
import type { BiliVideo, Project } from './model'
import { link } from './model'

export type Post = BiliVideo & { source: string; state: 'published' | 'pending' | 'ignored' }
type Settings = { keywords: string[]; following: string[]; enabled: boolean }
type Scan = {
  started: number
  finished: number
  trigger: string
  queries: number
  words: string[]
  added: number
  checked: number
  errors: string[]
}
export type Feed = {
  items: Post[]
  works: Item[]
  nextAt?: string
  running: null | { label: string; queries: number; total: number; added: number }
  options: Settings
  runs: Scan[]
}
type Item = { id: string; title: string; english: string; system: string; otherTitles?: string[] }
const names = { pending: '待审核', published: '已发布', ignored: '已忽略' }
const localtime = (d: number | string) =>
  new Date(d).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

export function VideoAdmin({
  data,
  items,
  projects,
  send,
  refresh,
}: {
  data: Feed
  items: Item[]
  projects: Project[]
  send: (path: string, data: unknown) => Promise<{ exists?: boolean; state?: Post['state']; bv?: string }>
  refresh: () => Promise<void>
}) {
  const [state, filter] = useState<Post['state']>('pending')
  const [q, query] = useState(''),
    [which, search] = useState('')
  const [entry, select] = useState<Post | null>(null)
  const [input, url] = useState('')
  const [conf, setup] = useState<Settings | null>(null)
  const [locked, lock] = useState(false),
    [feedback, message] = useState('')
  const [show, setShow] = useState(12)
  const [platform, platformName] = useState('')
  const lookup = [...items, ...data.works.filter((w) => !items.some((g) => g.id === w.id))]
  function patchAdapter(changes: Partial<NonNullable<BiliVideo['adapter']>>) {
    if (!entry?.adapter) return
    select({ ...entry, adapter: { ...entry.adapter, ...changes } })
  }
  function addWork() {
    if (!entry?.adapter || !which.trim() || !platform.trim()) return
    const title = which.trim()
    const match = lookup.find((g) =>
      [g.title, g.english, ...(g.otherTitles || [])].some(
        (x) => x?.trim().toLowerCase() === title.toLowerCase(),
      ),
    )
    if (match) {
      select({ ...entry, games: Array.from(new Set([...entry.games, match.id])) })
    } else if (!entry.newGames?.some((v) => v.title === title)) {
      select({ ...entry, newGames: [...(entry.newGames || []), { title, system: platform.trim() }] })
    }
    search('')
    platformName('')
  }
  const authors = Array.from(new Map(data.items.map((v) => [v.mid, v.author])).entries())
  const list = data.items
    .filter((v) => v.state === state && contains(v, q))
    .sort((a, b) => b.time.localeCompare(a.time))
  function toggle(ids: string[], id: string) {
    return ids.includes(id) ? ids.filter((y) => y !== id) : [...ids, id]
  }
  async function action(path: string, val: unknown, done: string) {
    if (locked) return
    message('')
    lock(true)
    try {
      const res = await send('/bili/' + path, val)
      if (path === 'submit') {
        if (res.state) filter(res.state)
        query(res.bv || '')
        setShow(data.items.length + 1)
        url('')
      }
      await refresh()
      message(res.exists ? '该视频已经收录，已定位到原稿件。' : done)
      select(null)
      setup(null)
    } catch (e) {
      message((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const save = (v: Post, next: Post['state']) =>
    action(
      'save',
      {
        bv: v.bv,
        topic: v.topic,
        category: v.category,
        version: v.version,
        summary: v.summary,
        games: v.games,
        adapter: v.adapter || null,
        newGames: v.adapter ? v.newGames || [] : [],
        projects: v.projects,
        state: next,
      },
      '稿件处理完成，当前状态为' + names[next],
    )
  const notice = feedback ? (
    <p className="b-notice" role="status">
      {feedback}
    </p>
  ) : null
  return (
    <section className="video-admin">
      <div className="b-over">
        <div>
          <h3>哔哩哔哩</h3>
          <p>
            {data.options.keywords.length} 个关键词 · 跟踪 {data.options.following.length} 位 UP 主 ·{' '}
            {data.nextAt ? '下次检查 ' + localtime(data.nextAt) : '自动检查已暂停'}
          </p>
        </div>
        <div className="admin-tools">
          <button
            className="secondary"
            onClick={() => {
              message('')
              setup(data.options)
            }}
          >
            <Settings2 size={16} />
            管理来源
          </button>
          <button
            className="primary"
            disabled={locked || !!data.running}
            onClick={() => action('check', {}, '已启动 B 站检索')}
          >
            <RefreshCw size={15} className={data.running ? 'spin' : ''} />
            {data.running ? '正在检查' : '检查 B 站'}
          </button>
        </div>
      </div>
      {data.running && (
        <div className="job-progress" role="status">
          {data.running.label} · 已查 {data.running.queries}/{data.running.total} 组，新增{' '}
          {data.running.added} 条
        </div>
      )}
      <form
        className="b-import"
        onSubmit={(e) => {
          e.preventDefault()
          void action('submit', { bv: input.trim() }, '视频已加入待审核，请核对游戏和版本。')
        }}
      >
        <input
          aria-label="视频链接或 BV 号"
          placeholder="粘贴 BV 号或 bilibili.com/video/ 完整链接"
          value={input}
          onChange={(e) => url(e.target.value)}
        />
        <button className="secondary" disabled={locked || !input.trim() || !!data.running}>
          <Plus size={16} />
          添加稿件
        </button>
      </form>
      {data.runs.length > 0 && (
        <details className="b-runs">
          <summary>
            检索记录 · 最近一轮新增 {data.runs[0].added} 条，{data.runs[0].errors.length} 条异常
          </summary>
          {data.runs.slice(0, 6).map((r) => (
            <div key={r.started}>
              <b>
                {localtime(r.started)}　{r.trigger}
              </b>{' '}
              · 核对 {r.checked} 条，新增 {r.added} 条<p>{r.words.join(' / ')}</p>
              {r.errors.map((msg) => (
                <small key={msg} className="warning">
                  {msg}
                </small>
              ))}
            </div>
          ))}
        </details>
      )}
      {!entry && !conf && notice}
      <div className="filters-bar">
        {(['pending', 'published', 'ignored'] as const).map((key) => (
          <button
            key={key}
            aria-pressed={state === key}
            onClick={() => {
              filter(key)
              setShow(12)
              query('')
            }}
          >
            {names[key]} {data.items.filter((x) => x.state === key).length}
          </button>
        ))}
        <label className="input">
          <Search size={15} />
          <input
            placeholder="按标题、UP 主或 BV 号筛选"
            aria-label="查找稿件"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
      </div>
      {!list.length && (
        <div className="empty">
          <Check size={28} />
          暂无匹配的稿件
        </div>
      )}
      {list.slice(0, show).map((v) => (
        <div className="review-v" key={v.bv}>
          <a href={original(v.bv)} target="_blank" rel="noreferrer">
            <Poster v={v} />
          </a>
          <div>
            <a href={original(v.bv)} target="_blank" rel="noreferrer">
              {v.title} <ArrowUpRight size={13} />
            </a>
            <p>
              {v.author} · {dateCN(v.time)} · {v.category}
            </p>
            <small>
              {v.bv} · {v.source}
            </small>
            {v.adapter &&
              v.state === 'published' &&
              v.games.map((id) => (
                <a key={id} className="linked-work" href={link('library', { game: id, author: v.mid })}>
                  查看游戏库 · {lookup.find((x) => x.id === id)?.title || id}
                  <ArrowUpRight size={13} />
                </a>
              ))}
          </div>
          <div className="admin-tools">
            {state === 'pending' && (
              <button disabled={locked} onClick={() => save(v, 'ignored')}>
                忽略
              </button>
            )}
            <button
              className="secondary"
              onClick={() => {
                message('')
                search('')
                platformName('')
                select(v)
              }}
            >
              {state === 'pending' ? '核对发布' : '编辑'}
            </button>
          </div>
        </div>
      ))}
      {list.length > show && (
        <div className="v-more">
          <button className="secondary" onClick={() => setShow(show + 12)}>
            显示更多
          </button>
        </div>
      )}
      {conf && (
        <Modal label="管理 B 站来源" close={() => setup(null)}>
          <div className="am-form b-form">
            <button className="circle dismiss" aria-label="关闭" onClick={() => setup(null)}>
              <X size={18} />
            </button>
            <h2>管理 B 站来源</h2>
            <p>
              使用公开搜索页，按 UP 主名称检索并校验 UID。每轮轮换最多 6 个关键词和 4 位 UP 主，核对最多 12
              条新稿件。搜索结果可能不完整，缺漏可手动添加。
            </p>
            <div className="form-line">
              随全站采集周期自动检查
              <button
                className="admin-switch"
                role="switch"
                aria-label="B 站定时检查"
                aria-checked={conf.enabled}
                onClick={() => setup({ ...conf, enabled: !conf.enabled })}
              >
                <span />
              </button>
            </div>
            <label>
              检索关键词（每行一个）
              <textarea
                rows={5}
                value={conf.keywords.join('\n')}
                onChange={(e) => setup({ ...conf, keywords: e.target.value.split('\n') })}
              />
            </label>
            <b>跟踪 UP 主 · {conf.following.length}</b>
            <p>添加某位作者的第一条视频后，即可在这里选择该作者。</p>
            <div className="b-chips">
              {authors.map(([mid, name]) => (
                <button
                  key={mid}
                  title={'UID ' + mid}
                  aria-pressed={conf.following.includes(mid)}
                  onClick={() => setup({ ...conf, following: toggle(conf.following, mid) })}
                >
                  {conf.following.includes(mid) && <Check size={12} />}
                  {name}
                </button>
              ))}
            </div>
            {notice}
            <button
              disabled={locked}
              className="primary"
              onClick={() =>
                action(
                  'config',
                  { ...conf, keywords: conf.keywords.map((s) => s.trim()).filter(Boolean) },
                  'B 站采集来源已保存',
                )
              }
            >
              保存来源
            </button>
          </div>
        </Modal>
      )}
      {entry && (
        <Modal label="核对 B 站稿件" close={() => select(null)}>
          <div className="am-form b-form">
            <button className="circle dismiss" aria-label="关闭" onClick={() => select(null)}>
              <X size={18} />
            </button>
            <h2>核对 B 站稿件</h2>
            <a href={original(entry.bv)} target="_blank" rel="noreferrer">
              {entry.title} ↗
            </a>
            <p>
              {entry.author} · {dateCN(entry.time)} · {entry.bv}
            </p>
            <label>
              收录标题
              <input
                value={entry.topic}
                maxLength={110}
                onChange={(e) => select({ ...entry, topic: e.target.value })}
              />
            </label>
            <div className="b-cols">
              <label>
                分类
                <select
                  value={entry.category}
                  onChange={(e) => select({ ...entry, category: e.target.value })}
                >
                  {kinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                版本（可留空）
                <input
                  placeholder="例如 1.0.2"
                  value={entry.version}
                  maxLength={36}
                  onChange={(e) => select({ ...entry, version: e.target.value.replace(/^v/i, '') })}
                />
              </label>
            </div>
            <label>
              说明
              <textarea
                value={entry.summary}
                maxLength={360}
                rows={2}
                onChange={(e) => select({ ...entry, summary: e.target.value })}
              />
            </label>
            <div className="creator-fields">
              <div className="form-line">
                <b>收录为作者适配版本</b>
                <button
                  className="admin-switch"
                  aria-label="收录为作者适配版本"
                  role="switch"
                  aria-checked={!!entry.adapter}
                  onClick={() =>
                    select({
                      ...entry,
                      adapter: entry.adapter
                        ? null
                        : { name: entry.topic.slice(0, 95), github: '', note: '' },
                    })
                  }
                >
                  <span />
                </button>
              </div>
              <small>
                仅为作者自己的作品开启。同一 UP 主对同一游戏的多次发布会归到同一个版本，按发布日期记录历史。
              </small>
              {entry.adapter && (
                <>
                  <label>
                    方案名称
                    <input
                      value={entry.adapter.name}
                      maxLength={95}
                      onChange={(e) => patchAdapter({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    适配平台（可选）
                    <input
                      placeholder="默认沿用游戏的原平台，例如 PC、Switch"
                      maxLength={28}
                      value={entry.adapter.system || ''}
                      onChange={(e) => patchAdapter({ system: e.target.value })}
                    />
                  </label>
                  <label>
                    适配说明
                    <input
                      placeholder="可填写适用设备、系统和注意事项"
                      value={entry.adapter.note}
                      maxLength={320}
                      onChange={(e) => patchAdapter({ note: e.target.value })}
                    />
                  </label>
                  <label>
                    此作者的 GitHub 地址（可选）
                    <input
                      type="url"
                      value={entry.adapter.github}
                      placeholder="https://github.com/作者/项目"
                      onChange={(e) => patchAdapter({ github: e.target.value.trim() })}
                    />
                  </label>
                  <small>优先使用同一作者方案已核实的仓库。没有仓库时，按钮会打开最新的作者原视频。</small>
                </>
              )}
            </div>
            <b>{entry.adapter ? '关联或新建游戏' : '关联游戏'}</b>
            <div className="b-chips">
              {entry.adapter &&
                entry.newGames?.map((draft, i) => (
                  <button
                    aria-pressed="true"
                    key={draft.title}
                    onClick={() => select({ ...entry, newGames: entry.newGames?.filter((_, j) => j !== i) })}
                  >
                    新建 · {draft.title} <X size={12} />
                  </button>
                ))}
              {entry.games.map((id) => (
                <button
                  key={id}
                  aria-pressed="true"
                  onClick={() => select({ ...entry, games: toggle(entry.games, id) })}
                >
                  {lookup.find((x) => x.id === id)?.title || id}
                  <X size={12} />
                </button>
              ))}
            </div>
            <input
              aria-label="查找关联游戏"
              placeholder={
                entry.adapter ? '输入游戏名，选择已有条目或在下方新建' : '输入游戏名添加关联，可多选'
              }
              maxLength={80}
              value={which}
              onChange={(e) => search(e.target.value)}
            />
            {which && (
              <div className="b-chips">
                {lookup
                  .filter(
                    (x) =>
                      !entry.games.includes(x.id) &&
                      [x.title, x.english, ...(x.otherTitles || [])]
                        .join(' ')
                        .toLowerCase()
                        .includes(which.toLowerCase()),
                  )
                  .slice(0, 8)
                  .map((x) => (
                    <button
                      key={x.id}
                      onClick={() => {
                        select({ ...entry, games: toggle(entry.games, x.id) })
                        search('')
                      }}
                    >
                      {x.title} · {x.system}
                    </button>
                  ))}
              </div>
            )}
            {entry.adapter && which.trim() && (
              <div className="new-work">
                <input
                  aria-label="新游戏原平台"
                  list="work-platforms"
                  maxLength={30}
                  placeholder="原作平台，如 PC"
                  value={platform}
                  onChange={(e) => platformName(e.target.value)}
                />
                <datalist id="work-platforms">
                  {Array.from(new Set(items.map((x) => x.system))).map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
                <button onClick={addWork} disabled={!platform.trim() || entry.newGames?.length === 8}>
                  <Plus size={14} />
                  新建并关联
                </button>
              </div>
            )}
            <div className="b-subtitle">关联双屏项目</div>
            <div className="b-chips">
              {projects.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={entry.projects.includes(p.id)}
                  onClick={() => select({ ...entry, projects: toggle(entry.projects, p.id) })}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <p>
              {entry.adapter
                ? '发布后游戏库立即更新。选中多款游戏时，这一方案将分别展示在各自详情页。'
                : '仅作为 B 站动态展示，不计为新的游戏版本。'}
            </p>
            {notice}
            <div className="admin-tools">
              <button
                className="secondary"
                disabled={locked}
                onClick={() => save(entry, entry.state === 'pending' ? 'ignored' : 'pending')}
              >
                {entry.state === 'pending' ? '忽略' : '退回待审核'}
              </button>
              <button
                className="primary"
                disabled={
                  locked ||
                  !entry.topic.trim() ||
                  (!!entry.adapter &&
                    (!entry.adapter.name.trim() || !(entry.games.length || entry.newGames?.length)))
                }
                onClick={() => save(entry, 'published')}
              >
                {entry.state === 'published' ? '保存修改' : '确认发布'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
