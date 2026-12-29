import { useState } from 'react'
import { ArrowUpRight, ChevronDown, History as Clock } from 'lucide-react'
import { useApi } from './model'
import { Status } from './parts'

type Entry = {
  bv?: string
  tag: string
  title: string
  url: string
  pre: boolean
  note: string
  at: string
  scope: string
}
type Timeline = {
  scope: 'project' | 'game'
  game: number
  project: number
  items: Entry[]
  limit: number
  offset: number
}

const highlights: Record<string, Record<string, string>> = {
  totk: {
    'tears-of-the-kingdom-1.0.1': '新增 4:3 宽屏布局，可在较宽的下屏上自动调整显示。',
    'tears-of-the-kingdom-1.0.0': '首版支持游戏 1.4.3，将林克的状态、地图与背包放到下屏。',
    'tears-of-the-kingdom-purah-pad-1.0.0-sickops.3':
      '适配 4:3 等宽副屏，搭配 Eden Duo 1.4.2 或更高版本自动切换布局。',
    'tears-of-the-kingdom-purah-pad-1.0.0-sickops.2':
      '新增对游戏 1.4.3 的支持。增益、料理效果和地区名称从游戏文件中读取。',
    'tears-of-the-kingdom-purah-pad-1.0.0-sickops':
      '首版面向 1.0.0 至 1.2.0，提供可缩放的小地图、生命值、精力和电池状态。',
  },
  hk: {
    '1.0.3': '修复 Steam 版被识别为不兼容的问题。双屏、触控和模组设置现已整合到游戏选项中。',
    '1.0.2': '下屏对话框更高，字体更大，说话人的名字也能完整显示。',
    '1.0.0': '首个公开版本。',
  },
  balatro: { 'v1.0': '首版将手牌、出牌、排序和弃牌移到下方触屏，上屏保留牌桌、小丑牌和得分。' },
  silk: {
    'v2.5.0': '修复 Android 8–10 上的移植失败，以及手柄按键漏触、卡住的问题。改善了画面流畅度。',
    'v2.4.0': '根据游戏版本自动选择匹配的 Unity 引擎，适配新版本内容。',
    'v2.3.0': '支持 GOG 版和云存档，也能手动选择 Linux 安装包。游戏文件会复制到应用目录。',
    'v2.2.0': '新增直接呈现选项，降低输入延迟，改善点按及连续按键识别。',
    'v2.1.0': '修复部分场景的动画问题，尝试解决主机手柄暂停和背包按键无响应。',
  },
  stardew: {
    'v0.5.2': '下屏的每日结算与主屏同步，金币数字会同时滚动。',
    'v0.5.1': '对话选项按文字长度调整行高，减少空白，同时保留适合手指点按的区域。',
    'v0.5.0': '轻触背包或商店的物品卡片，即可在下屏阅读完整说明。',
    'v0.4.0': '降低闲置面板的资源占用，优化瞄准和作物统计的刷新。',
    'v0.3.0': '支持在下屏查看社区中心收集包，并从背包提交所需物品。',
  },
  botw: {
    'breath-of-the-wild-1.2.0': '物品、任务及地名可以跟随游戏语言显示，新增多种欧洲语言的支持。',
    'breath-of-the-wild-1.1.1': '适配 4:3 等较宽的副屏，搭配 Eden Duo 1.4.2 及以上版本可自动切换布局。',
    'breath-of-the-wild-1.1.0': '新增对游戏 1.9.0 版本的支持，背包、地图、任务等功能可继续使用。',
    'breath-of-the-wild-1.0.0': '首版把希卡之石带到下屏，支持换装、进食、地图规划和传送。',
  },
}

function excerpt(note: string) {
  const v = note
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
  const start = v.findIndex((line) =>
    /^(what.s new|changes|changed|new|fixed|fixes|improvements|new games|新增|更新|修复)([ :：]|$)/i.test(
      line,
    ),
  )
  const lines = v.slice(start < 0 ? 0 : start)
  const filtered = lines.filter(
    (line) =>
      line.length > 20 &&
      !/\b0100[\da-f]{12}\b/i.test(line) &&
      !/^(?:download|install|how to|note when updating|sha256|full changelog|> |this release is|[★⭐])/i.test(
        line,
      ),
  )
  return (filtered.length ? filtered : lines).slice(0, 3).join('\n')
}
function Note({ entry: r, id, selected }: { entry: Entry; id: string; selected: string }) {
  const [expanded, show] = useState(false)
  const summary =
    r.bv || r.scope === '项目公告提及本作' || r.scope.includes('主程序') ? null : highlights[id]?.[r.tag]
  const content = r.note || r.title
  const tag = r.scope === '游戏插件' ? r.tag.replace(/^.*?-(?=\d+\.\d+\.\d+(?:[-.][\w.-]+)?$)/, '') : r.tag
  const shortened = r.bv ? content : excerpt(content)
  const toggle = !!summary || content.length > 70 || shortened !== content || content.includes('\n')
  return (
    <article className="version-note">
      <div className="version-head">
        <b title={r.tag}>{tag}</b>
        {(r.tag === selected || tag === selected || (r.bv && selected && r.tag === 'v' + selected)) && (
          <span className="current-tag">站内版本</span>
        )}
        {r.pre && <span className="preview-tag">预发布</span>}
        <time dateTime={r.at}>
          {(r.bv ? new Date(Date.parse(r.at) + 8 * 3600000).toISOString() : r.at)
            .slice(0, 10)
            .replaceAll('-', '.')}
        </time>
      </div>
      <span className="entry-context">{r.scope}</span>
      {summary && <p>{summary}</p>}
      {(!summary || expanded) && (
        <p className={expanded ? 'original' : 'original snippet'}>
          {content && content !== r.tag ? (expanded ? content : shortened) : '该版本没有单独的更新说明。'}
        </p>
      )}
      <div className="note-links">
        {toggle && (
          <button aria-expanded={expanded} onClick={() => show(!expanded)}>
            {expanded ? '收起' : summary ? '查看原文' : '展开全文'}
            <ChevronDown size={13} />
          </button>
        )}
        <a href={r.url} target="_blank" rel="noreferrer">
          {r.bv ? 'B 站原视频' : 'GitHub 原文'} <ArrowUpRight size={13} />
        </a>
      </div>
    </article>
  )
}
export function History({ id, ix, version }: { id: string; ix: number; version: string }) {
  const [scope, change] = useState(''),
    [offset, page] = useState(0)
  const { data, fail, retry } = useApi<Timeline>(
    'games/' + id + '/history?option=' + ix + '&offset=' + offset + (scope ? '&scope=' + scope : ''),
  )
  function move(at: number, tab?: string) {
    page(at)
    if (tab) change(tab)
    document.querySelector('.detail-tabs')?.scrollIntoView({ block: 'nearest' })
  }
  if (!data) return <Status fail={fail} retry={retry} />
  if (!data.game && !data.project)
    return (
      <div className="timeline-empty">
        <Clock size={27} />
        该方案暂无独立发布记录
      </div>
    )
  const count = data[data.scope]
  return (
    <div className="timeline">
      {!!data.project && !!data.game && (
        <div className="scopes">
          <button onClick={() => move(0, 'game')} aria-pressed={data.scope === 'game'}>
            本作相关 · {data.game}
          </button>
          <button onClick={() => move(0, 'project')} aria-pressed={data.scope === 'project'}>
            通用更新 · {data.project}
          </button>
        </div>
      )}
      <div className="history-caption">
        {data.scope === 'project'
          ? '这里收录主程序的通用改动，未必涉及本作。'
          : '按更新时间倒序，部分版本附中文摘要。'}
        共 {count} 条
      </div>
      {data.items.map((r, i) => (
        <Note key={r.url + r.tag + i} entry={r} id={id} selected={version} />
      ))}
      {count > data.limit && (
        <div className="history-pages">
          <button disabled={!offset} onClick={() => move(offset - data.limit)}>
            较新版本
          </button>
          <small>
            {Math.floor(offset / data.limit) + 1} / {Math.ceil(count / data.limit)}
          </small>
          <button disabled={offset + data.limit >= count} onClick={() => move(offset + data.limit)}>
            更早版本
          </button>
        </div>
      )}
    </div>
  )
}
