import { Metadata, Categories, statuses, type Category } from './library'
import { useNames, base } from './state'
import { useState, useEffect } from 'react'
import { diffLines, diffWordsWithSpace } from 'diff'
import { stringify } from 'yaml'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Copy, LockKeyholeOpen, Download, Search, Check, BookOpen } from 'lucide-react'
import { api, change, useBoard, actions, type Snap, type Resolution } from './state'
import { Cite, Flags, Drawer, ProposalStructuredView } from './common'
import {
  formatTier,
  RESOLUTION_LABELS,
  VOTE_STATUS_LABELS,
  sanitizeText,
} from './displayLabels'

function Exports({ id }: { id: string }) {
  const [show, S] = useState(false)
  const href = base + 'sessions/' + id + '/export?format='
  return (
    <div className="exports">
      <div className="row">
        <a className="button" download href={href + 'json'}>
          <Download />
          导出原始决策日志
        </a>
        <button type="button" aria-expanded={show} onClick={() => S(!show)}>
          <Download />
          导出正式决策文书
        </button>
      </div>
      {show && (
        <div className="notice">
          <span>文书包含揭封预判，请妥善保管。</span>
          <a download className="button" href={href + 'html'}>
            HTML · 打印 / PDF
          </a>
          <a download className="button" href={href + 'md'}>
            Markdown
          </a>
        </div>
      )}
    </div>
  )
}

export function DraftDiffView({ s }: { s: Snap }) {
  const { v0, v1, v2, v3 } = s.versions
  const [version, V] = useState('02'),
    [inline, I] = useState(false),
    [copied, C] = useState(false)
  const draft = version !== '02' ? v3 : v2
  if (!draft)
    return (
      <section>
        <h2>方案演进</h2>
        <h3>初始描述</h3>
        <pre>{sanitizeText(v0)}</pre>
        <h3>整理后的立案摘要</h3>
        {s.proposal ? (
          <ProposalStructuredView
            goal={s.proposal.goal}
            facts={s.proposal.standardizedText}
            constraints={s.proposal.constraints}
            candidates={s.proposal.candidates}
            tier={s.tier}
            type={s.proposal.type}
            research={s.proposal.research}
            needsResearch={s.proposal.needsResearch}
            researchReason={s.proposal.researchReason}
          />
        ) : (
          <p>{v1 ? sanitizeText(v1) : '等待立案确认后生成结构化摘要。'}</p>
        )}
        <p className="muted-note">综合方案生成后，可在此对照草案与初稿的变化。</p>
      </section>
    )

  const old = version === '23' ? sanitizeText(v2!.body) : sanitizeText(v0)
  const nextBody = sanitizeText(draft.body)
  const changes = inline ? diffWordsWithSpace(old, nextBody) : diffLines(old, nextBody)
  const yaml = stringify({
    核心结论: sanitizeText(draft.headline),
    前提条件: sanitizeText(draft.prerequisites),
    验收标准: sanitizeText(draft.acceptance),
    底线与退路: sanitizeText(draft.fallbackPlan || draft.stopLoss),
    禁止事项: (
      draft.prohibitions ?? s.flags.filter((f) => f.level === 'BLOCK').map((f) => f.reason)
    ).map(sanitizeText),
  })

  return (
    <>
      <div className="row spread">
        <select value={version} onChange={(e) => V(e.target.value)}>
          <option value="02">初始设想 → 综合草案</option>
          {v3 && <option value="03">初始设想 → 修订稿</option>}
          {v3 && <option value="23">综合草案 → 修订稿</option>}
        </select>
        <button type="button" onClick={() => I(!inline)}>
          {inline ? '并排对照' : '行内对照'}
        </button>
      </div>

      <section>
        {inline ? (
          <pre>
            {changes.map((c, i) => (
              <span className={c.added ? 'add' : c.removed ? 'del' : ''} key={i}>
                {c.value}
              </span>
            ))}
          </pre>
        ) : (
          <div className="pair">
            {[false, true].map((next) => (
              <div key={String(next)}>
                <h3>{next ? '调整后' : '调整前'}</h3>
                <pre>
                  {changes.map(
                    (c, i) =>
                      (next ? !c.removed : !c.added) && (
                        <span className={c.added ? 'add' : c.removed ? 'del' : ''} key={i}>
                          {c.value}
                        </span>
                      ),
                  )}
                </pre>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2>主要调整来源</h2>
        {draft.diff.map((r, i) => (
          <div className="msg" key={i}>
            <b>{r.from.join(' · ')}</b>　{sanitizeText(r.change)}{' '}
            {[...new Set(r.from.flatMap((k) => s.plans[k]?.citations ?? []))].map((id) => (
              <Cite id={id} key={id} />
            ))}
          </div>
        ))}
        <Flags flags={s.flags} />
      </section>

      <section>
        <div className="row spread">
          <h2>执行边界清单</h2>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(yaml)
                C(true)
                setTimeout(() => C(false), 1800)
              } catch {
                change({ error: '剪贴板权限不足，请选中清单手动复制' })
              }
            }}
          >
            <Copy />
            {copied ? '已复制' : '复制清单'}
          </button>
        </div>
        <pre>{yaml}</pre>
      </section>
    </>
  )
}

export function FinalizeView({ s }: { s: Snap }) {
  const idn = useNames()
  const { act, busy } = useBoard()
  const [reason, R] = useState(''),
    [action, A] = useState('FOLLOW_RESOLUTION'),
    [details, D] = useState(''),
    [ids, select] = useState<string[]>([]),
    [seal, reveal] = useState<{ chairpersonSeal: string; analysis: string }>()
  const r = s.committeeResolution,
    d = s.draft,
    l = s.limits,
    participants = s.participants
  const multi = d && d.type !== 'SINGLE'
  const allowed = ['FINAL', 'ACTION', 'CLOSED'].includes(s.status)

  if (!allowed)
    return (
      <section>
        <h2>揭封与终审</h2>
        <p>综合表决完成后开放揭封与终审操作。你的会前预判目前仍处于本地加密封存状态。</p>
      </section>
    )

  return (
    <>
      <div className="row spread">
        <span className="meta-pill">{formatTier(s.tier, participants.length)}</span>
        <span className="muted-note">综合表决与预判对照</span>
      </div>

      {r?.result === 'ADOPTED' && r.mark && (
        <div className="notice">多数坚持原方案 · 否决被 2/3 以上顾问票推翻，原决议锁定</div>
      )}

      <section>
        <div className="stats">
          {[
            '应到 ' + l.total + ' 人',
            '实到 ' + ((s.tally?.present ?? 0) + 1) + ' 人',
            '通过线 ' + l.pass + ' 票',
            '锁定线 ' + l.override + ' 票',
          ].map((x) => (
            <b key={x}>{x}</b>
          ))}
        </div>

        <div className="votes">
          {[
            ...participants.map((m) => ({
              alias: m.seat || m.alias,
              sub: [m.seat ? m.alias : '', m.model].filter(Boolean).join(' · '),
              voteKey: m.voteStatus ?? (m.ballot ? m.ballot.choice : m.absent ? 'ABSENT' : 'NOT_VOTED'),
              ids: m.ballot?.ids ?? [],
            })),
            {
              alias: idn.me,
              sub: '最终决策人',
              voteKey: s.chair ? s.chair.choice : s.remand ? 'VETOED' : 'WAITING',
              ids: s.chair?.ids ?? [],
            },
          ].map((m) => (
            <div key={m.alias}>
              <b>{m.alias}</b>
              <p>{m.sub || '—'}</p>
              <strong
                className={
                  m.voteKey === 'APPROVE'
                    ? 'mint'
                    : m.voteKey === 'ABSENT' || m.voteKey === 'DEFER'
                      ? 'amber'
                      : ''
                }
              >
                {m.voteKey === 'VETOED'
                  ? '已发回重议'
                  : m.voteKey === 'WAITING'
                    ? '待表态'
                    : (VOTE_STATUS_LABELS[m.voteKey] ?? m.voteKey)}
              </strong>{' '}
              {m.ids.length > 0 && <span className="vote-order">{m.ids.join(' › ')}</span>}
            </div>
          ))}
        </div>

        {s.motions.length > 0 && (
          <p className="mt-3">
            主张维持原方案 {s.motions.filter((x) => x.choice === 'MOTION_OVERRIDE_VETO').length} /{' '}
            {participants.length} 票
          </p>
        )}
        <Flags flags={s.flags} />
      </section>

      <details>
        <summary>
          顾问补充提醒与保留意见 · {participants.filter((m) => m.ballot?.reservation).length}
        </summary>
        {participants.map(
          (m) =>
            m.ballot?.reservation && (
              <pre key={m.alias}>
                {m.seat || m.alias}：{sanitizeText(m.ballot.reservation)}
              </pre>
            ),
        )}
      </details>

      <section className="pair">
        <div>
          <h2>
            <LockKeyholeOpen />
            会前直觉预判
          </h2>
          {seal ? (
            <>
              <pre>{sanitizeText(seal.chairpersonSeal)}</pre>
              <h3>{idn.moderatorTitle} · 偏差核对提示</h3>
              <p>{sanitizeText(seal.analysis)}</p>
            </>
          ) : (
            <button
              type="button"
              onClick={async () => {
                try {
                  reveal(await api('sessions/' + s.id + '/decide', { action: 'UNSEAL' }))
                } catch (err) {
                  change({ error: String(err) })
                }
              }}
            >
              揭封会前主观预判
            </button>
          )}
        </div>

        <div>
          <h2>{r ? idn.groupTitle + '最终结论' : '综合建议方案'}</h2>
          {r?.result === 'DEFERRED' ? (
            <div className="deferred-box">
              <div className="amber">
                {RESOLUTION_LABELS.DEFERRED} · {r.blockers.map(sanitizeText).join('，')}
              </div>
              {r.leanSuggestion && <p>现有信息倾向：{sanitizeText(r.leanSuggestion)}</p>}
              {r.missingQuestions?.length ? (
                <p>待补齐问题：{r.missingQuestions.map(sanitizeText).join('；')}</p>
              ) : null}
            </div>
          ) : (
            <>
              {r && (
                <strong className="mint">
                  {RESOLUTION_LABELS.ADOPTED} · {r.accepted.map(sanitizeText).join('、')}
                </strong>
              )}
              {d?.headline && <p className="headline-inline">{sanitizeText(d.headline)}</p>}
              <pre>{sanitizeText(d?.body)}</pre>
            </>
          )}
          <button type="button" onClick={() => change({ tab: 'diff' })}>
            查看方案修改对照
          </button>
        </div>
      </section>

      {s.status === 'FINAL' && (
        <section>
          <h2>{idn.me}表态</h2>
          <p>赞成或暂缓各计一票，正式结论按表决规则确定。</p>
          {multi && (
            <div className="pill-chips mt-3">
              {d.items.map((x) => (
                <button
                  type="button"
                  className={'pill-chip ' + (ids.includes(x.id) ? 'active' : '')}
                  key={x.id}
                  onClick={() =>
                    select(ids.includes(x.id) ? ids.filter((k) => k !== x.id) : [...ids, x.id])
                  }
                >
                  {ids.includes(x.id) ? ids.indexOf(x.id) + 1 + '. ' : ''}
                  {sanitizeText(x.id)} · {sanitizeText(x.content)}
                  {x.dependsOn.length ? '（前提：' + x.dependsOn.join('、') + '）' : ''}
                </button>
              ))}
            </div>
          )}
          <div className="row mt-4">
            <button
              type="button"
              className="primary"
              disabled={!!busy || (!!multi && !ids.length)}
              onClick={() => act('decide', { action: 'APPROVE', ids: multi ? ids : undefined })}
            >
              <Check />
              投票通过
            </button>
            <button type="button" disabled={!!busy} onClick={() => act('decide', { action: 'DEFER' })}>
              投票暂缓
            </button>
          </div>
          {s.remand < l.remand && (
            <div className="row mt-4">
              <input
                className="grow"
                value={reason}
                onChange={(e) => R(e.target.value)}
                placeholder="附理由否决，可发回重议一次"
              />
              <button
                type="button"
                className="danger"
                disabled={!!busy || !reason.trim()}
                onClick={() => act('decide', { action: 'VETO', reason })}
              >
                发回重议
              </button>
            </div>
          )}
        </section>
      )}

      {s.status === 'ACTION' && (
        <section>
          <h2>{idn.me}现实执行决定</h2>
          <p>执行登记独立记录你的最终行动，不篡改顾问团表决结论。</p>
          <div className="row mt-4">
            <select value={action} onChange={(e) => A(e.target.value)}>
              {Object.entries(actions).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              placeholder="执行备注（选填）"
              className="grow"
              value={details}
              onChange={(e) => D(e.target.value)}
            />
            <button
              type="button"
              disabled={!!busy}
              className="primary"
              onClick={() =>
                act('decide', {
                  chairpersonFinalAction: { choice: action, details: details.trim() || undefined },
                })
              }
            >
              登记并归档
            </button>
          </div>
        </section>
      )}

      {s.chairpersonFinalAction && (
        <section>
          <h2>执行决定 · {actions[s.chairpersonFinalAction.choice] ?? s.chairpersonFinalAction.choice}</h2>
          <p>{sanitizeText(s.chairpersonFinalAction.details)}</p>
          <Exports id={s.id} />
          <button type="button" onClick={() => change({ tab: 'archive' })}>
            <BookOpen />
            查看账本与复盘
          </button>
        </section>
      )}
    </>
  )
}

export type RecordItem = {
  categoryId?: string
  tags?: string[]
  executionStatus?: string
  executionNotes?: string
  id: string
  title?: string
  facts: string
  committeeResolution: Resolution
  chairpersonFinalAction: NonNullable<Snap['chairpersonFinalAction']>
  review?: Snap['review']
  minorityVerified?: boolean
  hasReservation?: boolean
  useMock?: boolean
}

type Ledger = {
  records: RecordItem[]
  stats: {
    total: number
    adoptionRate: number
    deferRate: number
    overrides: number
    minorityRate: number | null
  }
}

const dimensions = ['决策质量', '预测准确度', '执行质量', '实际结果', '环境变化', '可迁移教训'] as const

function Review({ item, close, saved }: { item: RecordItem; close: () => void; saved: () => void }) {
  const [md, M] = useState(''),
    [saving, B] = useState(false)
  const path = 'sessions/' + item.id
  useEffect(() => {
    fetch(base + path + '/minutes')
      .then((r) => (r.ok ? r.text() : '无法读取纪要'))
      .then(M)
      .catch(() => M('无法读取纪要'))
  }, [path])
  return (
    <Drawer title="会议纪要与复盘" close={close}>
      <div className="row">
        <Exports id={item.id} />{' '}
        <button type="button" onClick={() => useBoard.getState().open(item.id)}>
          打开原会话
        </button>
      </div>
      <Metadata item={item} saved={saved} />
      <article>
        <Markdown remarkPlugins={[remarkGfm]} components={{ img: () => null }}>
          {sanitizeText(md)}
        </Markdown>
      </article>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const data = Object.fromEntries(new FormData(e.currentTarget))
          B(true)
          try {
            await api(path + '/review', {
              review: data,
              minorityVerified: data.verify ? data.verify === 'yes' : undefined,
            })
            saved()
          } catch (err) {
            change({ error: String(err) })
          } finally {
            B(false)
          }
        }}
      >
        <h2>六维复盘</h2>
        {dimensions.map((k) => (
          <label key={k}>
            <span>{k}</span>
            <textarea name={k} required defaultValue={item.review?.[k]} rows={2} />
          </label>
        ))}
        {item.hasReservation && (
          <label>
            <span>少数保留意见是否得到验证</span>
            <select
              name="verify"
              defaultValue={
                item.minorityVerified === undefined ? '' : item.minorityVerified ? 'yes' : 'no'
              }
            >
              <option value="">尚无结论</option>
              <option value="yes">已验证</option>
              <option value="no">未得到验证</option>
            </select>
          </label>
        )}
        <button className="primary mt-4" disabled={saving}>
          保存复盘
        </button>
      </form>
    </Drawer>
  )
}

export function ArchiveView() {
  const idn = useNames(),
    [groups, G] = useState<Category[]>([]),
    [cat, C] = useState(''),
    [execution, E] = useState('')
  const [ledger, L] = useState<Ledger>(),
    [q, Q] = useState(''),
    [filter, F] = useState(''),
    [item, I] = useState<RecordItem>()

  function load() {
    api<Category[]>('categories')
      .then(G)
      .catch((e) => change({ error: String(e) }))
    api<Ledger>('archive')
      .then(L)
      .catch((e) => change({ error: String(e) }))
  }
  useEffect(load, [])

  const filtered = ledger?.records.filter(
    (r) =>
      (!cat || (r.categoryId ?? 'none') === cat) &&
      (!execution || (r.executionStatus ?? 'PENDING') === execution) &&
      [r.facts, r.title, r.tags, r.executionNotes].join().toLowerCase().includes(q.toLowerCase()) &&
      (!filter ||
        (filter === 'LOCK'
          ? r.committeeResolution.result === 'ADOPTED' && r.committeeResolution.mark
          : r.committeeResolution.result === filter)),
  )
  const s = ledger?.stats
  const percent = (x: number | null) => (x === null ? '—' : (100 * x).toFixed(1) + '%')

  return (
    <div className="archive-page">
      <div className="heading">
        <h1>历史决策账本</h1>
        <p>同一会话按最新复盘统计，少数意见验证率仅计已给出结论的记录。</p>
      </div>
      {s && (
        <section className="stats">
          {['决策总数', idn.groupTitle + '通过率', '暂缓率', '自主另行处理', '少数意见验证率'].map(
            (k, i) => (
              <div key={k}>
                <p>{k}</p>
                <h1>
                  {
                    [
                      s.total,
                      percent(s.adoptionRate),
                      percent(s.deferRate),
                      s.overrides,
                      percent(s.minorityRate),
                    ][i]
                  }
                </h1>
              </div>
            ),
          )}
        </section>
      )}
      <div className="ledger">
        <Categories groups={groups} cat={cat} select={C} reload={load} />
        <section>
          <div className="row">
            <select value={execution} onChange={(e) => E(e.target.value)}>
              <option value="">全部执行状态</option>
              {Object.entries(statuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <Search />
            <input
              className="grow"
              value={q}
              onChange={(e) => Q(e.target.value)}
              placeholder="搜索标题、背景或标签"
            />
            <select value={filter} onChange={(e) => F(e.target.value)}>
              <option value="">全部结论</option>
              <option value="ADOPTED">建议采纳</option>
              <option value="DEFERRED">暂缓决定</option>
              <option value="LOCK">多数锁定</option>
            </select>
          </div>
          {filtered?.map((r) => (
            <button type="button" className="record" key={r.id} onClick={() => I(r)}>
              <b>
                {sanitizeText(r.title || r.facts.slice(0, 60))}
                <p>
                  {statuses[r.executionStatus ?? 'PENDING'] ?? '待执行'}
                  {r.tags?.length ? ' · ' + r.tags.join(' / ') : ''}
                </p>
              </b>
              <span>{r.useMock ? '演示' : '实时'}</span>
              <strong className={r.committeeResolution.result === 'ADOPTED' ? 'mint' : 'amber'}>
                {RESOLUTION_LABELS[r.committeeResolution.result] ?? r.committeeResolution.result}
              </strong>
              <span>{actions[r.chairpersonFinalAction.choice] ?? r.chairpersonFinalAction.choice}</span>
              <span>{r.review ? '已复盘' : '待复盘'}</span>
            </button>
          ))}
          {!ledger?.records.length && (
            <p className="mt-4">完成终审并登记执行决定后，纪要会出现在这里。</p>
          )}
          {!!ledger?.records.length && !filtered?.length && (
            <p className="mt-4">没有匹配项，请调整分类或筛选条件。</p>
          )}
        </section>
      </div>
      {item && (
        <Review
          item={item}
          close={() => I(undefined)}
          saved={() => {
            I(undefined)
            load()
          }}
        />
      )}
    </div>
  )
}
