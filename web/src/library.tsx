import { useEffect, useState } from 'react'
import { api, change, state, useBoard, type Snap } from './state'
import type { RecordItem } from './results'
export type Category = { id: string; name: string }
type Snip = {
  id?: string
  title: string
  content: string
  group: string
  targetField: 'both' | 'constraints' | 'facts'
  autoAttach: boolean
}
const empty: Snip = { title: '', group: '个人', content: '', targetField: 'facts', autoAttach: false }
export const statuses: Record<string, string> = {
  PENDING: '待执行',
  IN_PROGRESS: '执行中',
  COMPLETED: '已完成',
  ABANDONED: '已放弃',
}
const fail = (e: unknown) => change({ error: String(e) })
export function download(name: string, value: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([value], { type: 'application/octet-stream' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function Snippets() {
  const [rows, L] = useState<Snip[]>([]),
    [v, V] = useState(empty),
    [msg, M] = useState('')
  function load(data?: unknown) {
    api<Snip[]>('snippets', data)
      .then((r) => {
        L(r)
        V(empty)
        M(data ? '已保存' : '')
      })
      .catch((e) => M(String(e)))
  }
  useEffect(() => load(), [])
  return (
    <>
      <div className="row">
        <button onClick={() => download('yinkai-snippets.json', JSON.stringify(rows, null, 2))}>
          导出 JSON
        </button>
        <label>
          导入 JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              try {
                const f = e.target.files?.[0]
                if (f) load({ items: JSON.parse(await f.text()) })
              } catch {
                M('请使用有效的 JSON 数组')
              }
            }}
          />
        </label>
        {msg}
      </div>
      {rows.map((r) => (
        <section key={r.id}>
          <div className="row spread">
            <b>
              {r.group} / {r.title} {r.autoAttach ? '· 自动挂载' : ''}
            </b>
            <div className="row">
              <button onClick={() => V(r)}>编辑</button>
              <button
                onClick={() => {
                  if (confirm('删除该片段？')) load({ remove: r.id })
                }}
              >
                删除
              </button>
            </div>
          </div>
          <p>{r.content}</p>
        </section>
      ))}
      <h3>{v.id ? '编辑片段' : '新增片段'}</h3>
      <div className="fields">
        <label>
          标题
          <input value={v.title} onChange={(e) => V({ ...v, title: e.target.value })} />
        </label>
        <label>
          分组
          <input value={v.group} onChange={(e) => V({ ...v, group: e.target.value })} />
        </label>
        <label>
          目标栏
          <select
            value={v.targetField}
            onChange={(e) => V({ ...v, targetField: e.target.value as Snip['targetField'] })}
          >
            <option value="facts">事实</option>
            <option value="constraints">约束</option>
            <option value="both">两栏</option>
          </select>
        </label>
      </div>
      <textarea
        rows={4}
        placeholder="可公开给参会模型的内容"
        value={v.content}
        onChange={(e) => V({ ...v, content: e.target.value })}
      />
      <label className="setting">
        自动挂载
        <input
          type="checkbox"
          checked={v.autoAttach}
          onChange={(e) => V({ ...v, autoAttach: e.target.checked })}
        />
      </label>
      <button disabled={!v.title.trim() || !v.content.trim()} onClick={() => load({ items: [v] })}>
        保存片段
      </button>
      <button onClick={() => V(empty)}>清空表单</button>
    </>
  )
}
export function Quick({
  target,
  append,
  auto,
  setAuto,
}: {
  target: string
  append: (s: string) => void
  auto: Snip[]
  setAuto: (s: Snip[]) => void
}) {
  const [list, L] = useState<Snip[]>([]),
    [checked, C] = useState<string[]>([])
  useEffect(() => {
    api<Snip[]>('snippets')
      .then((rows) => {
        const a = rows.filter((v) => v.targetField === target || v.targetField === 'both')
        L(a)
        setAuto(a.filter((v) => v.autoAttach))
      })
      .catch(fail)
  }, [])
  return (
    <div className="quick">
      <div className="row">
        {auto.map((v) => (
          <button
            type="button"
            className="selected"
            title={v.content}
            key={v.id}
            onClick={() => setAuto(auto.filter((s) => s.id !== v.id))}
          >
            {v.title} ×
          </button>
        ))}
      </div>
      <details>
        <summary>快捷导入基础信息</summary>
        {list.map((v) => (
          <div key={v.id} className="row">
            <input
              aria-label={'勾选' + v.title}
              type="checkbox"
              checked={checked.includes(v.content)}
              onChange={(e) =>
                C(e.target.checked ? [...checked, v.content] : checked.filter((x) => x !== v.content))
              }
            />
            <button type="button" title={v.content} onClick={() => append(v.content)}>
              {v.group} · {v.title}
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={!checked.length}
          onClick={() => {
            append(checked.join('\n'))
            C([])
          }}
        >
          批量插入
        </button>
      </details>
    </div>
  )
}
export function useImports() {
  const [facts, F] = useState<Snip[]>([]),
    [goal, G] = useState<Snip[]>([]),
    [ids, I] = useState<string[]>([]),
    [files, L] = useState<Material[]>([])
  const extras = (a: Snip[], v: string) => a.map((r) => r.content).filter((c) => !v.includes(c))
  return { facts, F, goal, G, ids, I, files, L, extras }
}
type Imports = ReturnType<typeof useImports>
type Material = { source: string; originalExcerpt: string; limitations: string; kind: 'C' | 'F' }
type Dialog = { id: string; title: string; updated: number; count: number }
type Form = { title: string; objectiveFacts: string; valueConstraints: string; initialDraft: string }
export function Materials({ imp, fill }: { imp: Imports; fill: (v: Form) => void }) {
  const [rows, R] = useState<Dialog[]>([]),
    [term, T] = useState(''),
    [msg, M] = useState(''),
    [busy, B] = useState(false),
    [picked, P] = useState('')
  const mock = useBoard((v) => v.mock),
    { files, L } = imp
  async function work(fn: () => Promise<void>) {
    B(true)
    M('处理中…')
    try {
      await fn()
    } catch (e) {
      M('读取失败，请检查文件格式、文本层、大小或模型配置。' + String(e))
    } finally {
      B(false)
    }
  }
  function read(input: FileList | null, kind: 'C' | 'F') {
    const a = Array.from(input ?? [])
    void work(async () => {
      if (a.length + files.length > 12 || a.some((f) => f.size > 5242880))
        throw Error('最多 12 份，每份 5 MB')
      const result = [...files]
      for (const f of a) {
        const content = await new Promise<string>((ok, bad) => {
          const reader = new FileReader()
          reader.onerror = bad
          reader.onload = () => ok(String(reader.result).split(',')[1])
          reader.readAsDataURL(f)
        })
        result.push(await api<Material>('file', { source: f.name, content, kind }))
      }
      L(result)
      M('素材随立案保存，可展开检查或移除。')
    })
  }
  const host = useBoard((v) => v.identity.moderatorTitle)
  function extract(id?: string) {
    if (!mock && !confirm('将选中素材正文发送给主持模型，可能产生费用。继续？')) return
    void work(async () => {
      const list = id ? [await api<Material>('conversations', { id })] : files
      if (id && files.length >= 12) throw Error('素材已满')
      const v = await api<Form>('summarize', { materials: list, useMock: mock })
      if (id) L([...files, ...list])
      fill(v)
      M('已回填公开栏，请检查事实和约束。')
    })
  }
  return (
    <details className="insert">
      <summary>从外部导入素材　·　DSH 对话 / 本地附件 {files.length || ''}</summary>
      <p>选中的材料将作为公开证据。请先移除密钥、私密预判等敏感内容。</p>
      <div className="row">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            work(async () => {
              const a = await api<Dialog[]>('conversations')
              R(a)
              M(a.length ? '请选择对话' : '未取得宿主会话，请导入 JSON 或 Markdown')
            })
          }
        >
          从 DSH 对话导入初版方案
        </button>
        <input
          placeholder="搜索对话标题、时间或消息数"
          value={term}
          onChange={(e) => T(e.target.value)}
        />
      </div>
      {!!rows.length && (
        <>
          <select aria-label="选择对话" value={picked} onChange={(e) => P(e.target.value)}>
            <option value="">选择对话</option>
            {rows
              .filter((r) => (r.title + new Date(r.updated).toLocaleString() + r.count).includes(term))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} · {new Date(r.updated).toLocaleString()} · {r.count} 条
                </option>
              ))}
          </select>
          <button type="button" disabled={busy || !picked} onClick={() => extract(picked)}>
            由{host}提炼为初版方案
          </button>
        </>
      )}
      <div className="fields">
        <label>
          导入会话 JSON / Markdown
          <input
            disabled={busy}
            type="file"
            accept=".json,.md,.markdown"
            onChange={(e) => read(e.target.files, 'C')}
          />
        </label>
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (!busy) read(e.dataTransfer.files, 'F')
          }}
        >
          点击或拖入文件 · 每份 ≤ 5 MB
          <input disabled={busy} type="file" multiple onChange={(e) => read(e.target.files, 'F')} />
        </label>
      </div>
      {files.map((f, i) => (
        <details key={i}>
          <summary>
            {f.source} · {f.limitations}
          </summary>
          <pre>{f.originalExcerpt}</pre>
          <button type="button" onClick={() => L(files.filter((_, j) => i !== j))}>
            移除素材
          </button>
        </details>
      ))}
      <button type="button" disabled={busy || !files.length} onClick={() => extract()}>
        由{host}总结并填入
      </button>{' '}
      {msg}
    </details>
  )
}
export function HistoryPicker({ imp }: { imp: Imports }) {
  const [rows, R] = useState<RecordItem[]>([]),
    [groups, G] = useState<Category[]>([]),
    [cats, C] = useState<string[]>([]),
    [q, Q] = useState(''),
    [n, N] = useState(3)
  useEffect(() => {
    api<{ records: RecordItem[] }>('archive')
      .then((v) => R(v.records))
      .catch(fail)
    api<Category[]>('categories').then(G).catch(fail)
  }, [])
  const { ids, I } = imp
  function select(a: string[], limit: number) {
    C(a)
    N(limit)
    I(
      a
        .flatMap((k) =>
          rows
            .filter((v) => (v.categoryId ?? 'none') === k)
            .slice(0, limit)
            .map((v) => v.id),
        )
        .slice(0, 30),
    )
  }
  return (
    <details className="insert">
      <summary>前置历史决策联动　·　已选 {ids.length} / 30</summary>
      <p>选中分类自动带入最近 N 条，可逐条调整。执行进展和复盘教训将作为公开证据。</p>
      <div className="row">
        <button type="button" onClick={() => select([], n)}>
          单条选择 / 清空
        </button>
        {groups.map((g) => (
          <button
            type="button"
            className={cats.includes(g.id) ? 'selected' : ''}
            key={g.id}
            onClick={() =>
              select(cats.includes(g.id) ? cats.filter((k) => k !== g.id) : [...cats, g.id], n)
            }
          >
            {g.name}
          </button>
        ))}
        <label>
          每类最近
          <input
            type="number"
            min={1}
            max={30}
            value={n}
            onChange={(e) => select(cats, Math.max(1, Math.min(30, +e.target.value)))}
          />
        </label>
      </div>
      <input placeholder="搜索历史决策与标签" value={q} onChange={(e) => Q(e.target.value)} />
      <div className="picker">
        {rows
          .filter(
            (r) =>
              (!cats.length || cats.includes(r.categoryId ?? 'none')) &&
              [r.title, r.facts, r.tags].join().includes(q),
          )
          .map((r) => (
            <label key={r.id}>
              <input
                type="checkbox"
                disabled={!ids.includes(r.id) && ids.length >= 30}
                checked={ids.includes(r.id)}
                onChange={(e) => I(e.target.checked ? [...ids, r.id] : ids.filter((k) => k !== r.id))}
              />{' '}
              {r.title || r.facts.slice(0, 55)} · {statuses[r.executionStatus ?? 'PENDING']}　
              {r.executionNotes}
              <p>{r.review?.可迁移教训}</p>
            </label>
          ))}
      </div>
      {!rows.length && <p>归档第一份决策后可在此引用。</p>}
    </details>
  )
}
export function Categories({
  groups,
  cat,
  select,
  reload,
}: {
  groups: Category[]
  cat: string
  select: (k: string) => void
  reload: () => void
}) {
  const [name, N] = useState('')
  const send = (data: unknown) =>
    api('categories', data)
      .then(() => {
        N('')
        select('')
        reload()
      })
      .catch(fail)
  return (
    <section className="categories">
      <h3>分类管理</h3>
      <button className={!cat ? 'selected' : ''} onClick={() => select('')}>
        全部分类
      </button>
      {groups.map((g) => (
        <button
          key={g.id}
          className={cat === g.id ? 'selected' : ''}
          onClick={() => {
            select(g.id)
            N(g.id === 'none' ? '' : g.name)
          }}
        >
          {g.name}
        </button>
      ))}
      <input placeholder="分类名称" value={name} onChange={(e) => N(e.target.value)} />
      <button disabled={!name.trim()} onClick={() => send({ name })}>
        新增分类
      </button>
      {cat && cat !== 'none' && (
        <>
          <button disabled={!name.trim()} onClick={() => send({ id: cat, name })}>
            重命名
          </button>
          <button
            onClick={() => {
              if (confirm('删除分类并将记录移至未分类？')) void send({ id: cat })
            }}
          >
            删除分类
          </button>
        </>
      )}
    </section>
  )
}
export function Metadata({ item: r, saved }: { item: RecordItem; saved: () => void }) {
  const [cats, C] = useState<Category[]>([]),
    [remove, D] = useState(false)
  useEffect(() => {
    api<Category[]>('categories').then(C).catch(fail)
  }, [])
  const path = 'sessions/' + r.id
  function done() {
    if (state().id === r.id) change({ id: '', s: undefined })
    void state().sync()
    saved()
  }
  return (
    <details>
      <summary>编辑决策与执行情况</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const v = Object.fromEntries(new FormData(e.currentTarget))
          api(path + '/metadata', {
            ...v,
            tags: String(v.tags)
              .split(/[,，]/)
              .map((t) => t.trim())
              .filter(Boolean),
          })
            .then(done)
            .catch(fail)
        }}
      >
        <label>
          标题
          <input name="title" required defaultValue={r.title || r.facts.slice(0, 60)} />
        </label>
        <label>
          分类
          <select name="categoryId" key={cats.length} defaultValue={r.categoryId ?? 'none'}>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          标签（逗号分隔）
          <input name="tags" defaultValue={r.tags?.join('，')} />
        </label>
        <label>
          执行状态
          <select name="executionStatus" defaultValue={r.executionStatus ?? 'PENDING'}>
            {Object.entries(statuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          执行进展
          <textarea name="executionNotes" defaultValue={r.executionNotes} />
        </label>
        <button className="primary">保存变更</button>
        <button type="button" onClick={() => D(true)}>
          删除决策
        </button>
        {remove && (
          <div role="alertdialog" className="notice">
            永久删除会议、证据、预判、纪要及账本记录？已引用到其他会议的快照将保留。
            <button type="button" onClick={() => D(false)}>
              取消
            </button>
            <button
              className="danger"
              type="button"
              onClick={() =>
                api(path + '/delete', { confirm: r.id })
                  .then(done)
                  .catch(fail)
              }
            >
              确认永久删除
            </button>
          </div>
        )}
      </form>
    </details>
  )
}
