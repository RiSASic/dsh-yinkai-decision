import { useNames } from './state'
import { useRef, useState, useEffect } from 'react'
import {
  ArrowUp,
  BookOpen,
  Scale,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Pause,
  Vote,
  MessageSquare,
  Mic,
  HelpCircle,
  Sparkles,
  AlertTriangle,
  Clock,
  MinusCircle,
  CircleDashed,
  Check,
  Download,
  ChevronRight,
  SkipForward,
  AlertCircle,
} from 'lucide-react'
import { change, type Chat, type Snap, useBoard, status, actions } from './state'
import { Flags, Cite, Drawer, ProposalStructuredView } from './common'
import {
  STAGE_LABELS,
  MSG_TAG_LABELS,
  VOTE_STATUS_LABELS,
  RESOLUTION_LABELS,
  formatTier,
  sanitizeText,
} from './displayLabels'

function Inline({ value }: { value: string }) {
  const clean = sanitizeText(value)
  return (
    <>
      {clean.split(/(@M-\d{2}|\[(?:E|H|F|C|MAGI)-\d+\])/g).map((k, i) =>
        k.startsWith('@M-') ? (
          <button
            type="button"
            className="mention"
            key={i}
            onClick={(event) => {
              const parent = event.currentTarget.closest('.flow')
              if (!parent) return
              const nodes = [
                ...parent.querySelectorAll<HTMLElement>('[data-author="' + k.slice(1) + '"]'),
              ]
              const node =
                nodes.findLast((n) => !!(n.compareDocumentPosition(event.currentTarget) & 4)) ?? nodes[0]
              node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              node?.animate(
                [{ background: 'rgba(37, 99, 235, 0.14)' }, { background: 'transparent' }],
                1400,
              )
            }}
          >
            {k}
          </button>
        ) : /^\[(E|H|F|C|MAGI)-/.test(k) ? (
          <Cite key={i} id={k.slice(1, -1)} />
        ) : (
          k
        ),
      )}
    </>
  )
}

function VoteBadgeIcon({ statusKey }: { statusKey: string }) {
  if (statusKey === 'APPROVE') return <CheckCircle2 className="icon-approve" />
  if (statusKey === 'DEFER') return <Clock className="icon-defer" />
  if (statusKey === 'ABSTAIN') return <MinusCircle className="icon-abstain" />
  if (statusKey === 'ABSENT') return <AlertTriangle className="icon-absent" />
  return <CircleDashed className="icon-not-voted" />
}

function ClarifyCard({ s }: { s: Snap }) {
  const idn = useNames()
  const { act, busy } = useBoard()
  const clarify = s.clarify!
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [customText, setCustomText] = useState<Record<string, string>>({})

  useEffect(() => {
    setSelected({})
    setCustomText({})
  }, [clarify.round, s.id])

  const answeredCount = clarify.questions.filter(
    (q) => customText[q.id]?.trim() || selected[q.id]?.trim(),
  ).length

  async function submitAnswers() {
    const answers = clarify.questions
      .map((q) => {
        const picked = selected[q.id]?.trim() ?? ''
        const extra = customText[q.id]?.trim() ?? ''
        const answer = [picked, extra].filter(Boolean).join('；补充：')
        return { id: q.id, question: q.question, answer }
      })
      .filter((a) => a.answer)
    if (!answers.length) return
    await act('clarify', { action: 'answer', answers })
  }

  return (
    <section className="clarify-card" data-stage="CLARIFY_LOOP">
      <div className="clarify-head">
        <div className="clarify-icon">
          <HelpCircle />
        </div>
        <div>
          <h3>
            {idn.moderatorTitle}主动追问
            <span className="clarify-round">第 {clarify.round} / 2 轮</span>
          </h3>
          <p>{sanitizeText(clarify.summary)}</p>
        </div>
      </div>

      <div className="clarify-list">
        {clarify.questions.map((q, idx) => {
          const picked = selected[q.id] ?? ''
          return (
            <div className="clarify-q" key={q.id}>
              <div className="clarify-q-title">
                <span className="q-num">{idx + 1}</span>
                <span>{sanitizeText(q.question)}</span>
              </div>
              <div className="pill-chips">
                {q.options.map((opt) => {
                  const active = picked === opt
                  return (
                    <button
                      type="button"
                      key={opt}
                      className={'pill-chip ' + (active ? 'active' : '')}
                      onClick={() => setSelected((prev) => ({ ...prev, [q.id]: active ? '' : opt }))}
                    >
                      {active && <Check />}
                      <span>{sanitizeText(opt)}</span>
                    </button>
                  )
                })}
              </div>
              {q.allowCustom !== false && (
                <input
                  className="clarify-input"
                  placeholder="也可以直接补充你自己的实际情况（选填）…"
                  value={customText[q.id] ?? ''}
                  onChange={(e) => setCustomText((prev) => ({ ...prev, [q.id]: e.target.value }))}
                />
              )}
            </div>
          )
        })}
      </div>

      <div className="clarify-footer">
        <button
          type="button"
          className="ghost-btn"
          disabled={!!busy}
          onClick={() => act('clarify', { action: 'skip' })}
        >
          <SkipForward />
          信息够了，直接开始讨论
        </button>
        <button
          type="button"
          className="primary"
          disabled={!!busy || answeredCount === 0}
          onClick={submitAnswers}
        >
          <ArrowUp />
          提交补充并继续（已填 {answeredCount}/{clarify.questions.length}）
        </button>
      </div>
    </section>
  )
}

function DecisionSummaryCard({ s }: { s: Snap }) {
  const idn = useNames()
  const { act, busy } = useBoard()
  const [showVeto, setShowVeto] = useState(false)
  const [vetoReason, setVetoReason] = useState('')
  const [execChoice, setExecChoice] = useState('FOLLOW_RESOLUTION')
  const [execNote, setExecNote] = useState('')
  const [pickedIds, setPickedIds] = useState<string[]>([])

  const d = s.draft
  const r = s.committeeResolution
  const isDeferred = r?.result === 'DEFERRED'
  const multi = !!d && d.type !== 'SINGLE'

  useEffect(() => {
    if (d?.items?.length && !pickedIds.length) {
      setPickedIds([d.items[0].id])
    }
  }, [d?.items?.length, s.id])

  if (!d && !r) return null

  const headline = isDeferred
    ? '暂缓决定 · 建议先补齐关键信息'
    : sanitizeText(d?.headline) ||
      (d?.items?.[0]?.content ? '推荐：' + sanitizeText(d.items[0].content) : '综合决策建议')

  const steps = d?.actionSteps?.length
    ? d.actionSteps
    : (d?.body ?? '')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)

  const rationale =
    sanitizeText(d?.rationale) ||
    (d?.diff?.length ? d.diff.map((x) => sanitizeText(x.change)).join('；') : '')

  const fallback = sanitizeText(d?.fallbackPlan || d?.stopLoss)

  return (
    <section
      className={'decision-card ' + (isDeferred ? 'is-deferred' : 'is-recommended')}
      data-stage="VOTE_AND_FINALIZE"
    >
      <div className="decision-card-badge">
        <Sparkles />
        <span>
          {r
            ? `${idn.groupTitle}最终结论 · ${RESOLUTION_LABELS[r.result] ?? r.result}`
            : '最终决策结论与执行建议'}
        </span>
        {r?.result === 'ADOPTED' && r.mark && (
          <span className="meta-pill amber">{RESOLUTION_LABELS[r.mark] ?? r.mark}</span>
        )}
      </div>

      <h2 className="decision-headline">{headline}</h2>

      {isDeferred ? (
        <div className="decision-grid">
          {r.leanSuggestion && (
            <div className="decision-section">
              <h4>在现有信息下的倾向建议</h4>
              <p>{sanitizeText(r.leanSuggestion)}</p>
            </div>
          )}
          <div className="decision-section">
            <h4>导致暂缓的关键缺口</h4>
            <ul className="decision-steps">
              {(r.missingQuestions?.length ? r.missingQuestions : r.blockers).map((q, i) => (
                <li key={i}>
                  <span className="step-num">{i + 1}</span>
                  <span>{sanitizeText(q)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="decision-grid">
          {steps.length > 0 && (
            <div className="decision-section">
              <h4>具体怎么做</h4>
              <ol className="decision-steps">
                {steps.map((step, i) => (
                  <li key={i}>
                    <span className="step-num">{i + 1}</span>
                    <span>{sanitizeText(step)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {rationale && (
            <div className="decision-section">
              <h4>为什么这样选</h4>
              <p>{rationale}</p>
            </div>
          )}

          {(fallback || d?.prerequisites || s.flags.length > 0) && (
            <div className="decision-section fallback-box">
              <h4>需要注意的底线与备选退路</h4>
              {fallback && <p>{fallback}</p>}
              {d?.prerequisites && (
                <p className="muted-line">实施前提：{sanitizeText(d.prerequisites)}</p>
              )}
              <Flags flags={s.flags} />
            </div>
          )}
        </div>
      )}

      {s.status === 'FINAL' && (
        <div className="decision-actions-box">
          {multi && d && (
            <div className="multi-pick">
              <span className="multi-pick-label">选择你赞成的方案（按优先顺序点击）：</span>
              <div className="pill-chips">
                {d.items.map((item) => {
                  const idx = pickedIds.indexOf(item.id)
                  const active = idx >= 0
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={'pill-chip ' + (active ? 'active' : '')}
                      onClick={() =>
                        setPickedIds(
                          active ? pickedIds.filter((k) => k !== item.id) : [...pickedIds, item.id],
                        )
                      }
                    >
                      {active && <b>{idx + 1}.</b>}
                      <span>
                        {sanitizeText(item.id)} · {sanitizeText(item.content)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="decision-btn-row">
            <button
              type="button"
              className="primary"
              disabled={!!busy || (multi && !pickedIds.length)}
              onClick={() => act('decide', { action: 'APPROVE', ids: multi ? pickedIds : undefined })}
            >
              <Check />
              采纳该方案
            </button>
            <button type="button" disabled={!!busy} onClick={() => setShowVeto((v) => !v)}>
              让我调整或否决
            </button>
            <button
              type="button"
              className="ghost-btn"
              disabled={!!busy}
              onClick={() => act('decide', { action: 'DEFER' })}
            >
              暂缓决定
            </button>
          </div>

          {showVeto && (
            <div className="veto-inline">
              {s.remand < s.limits.remand ? (
                <>
                  <input
                    value={vetoReason}
                    onChange={(e) => setVetoReason(e.target.value)}
                    placeholder="说明哪里需要调整或否决理由，顾问团将据此重议一次…"
                  />
                  <button
                    type="button"
                    className="danger"
                    disabled={!!busy || !vetoReason.trim()}
                    onClick={async () => {
                      if (await act('decide', { action: 'VETO', reason: vetoReason })) {
                        setVetoReason('')
                        setShowVeto(false)
                      }
                    }}
                  >
                    发回重议
                  </button>
                </>
              ) : (
                <span className="muted-line">
                  本次会话已使用过重议机会，可直接采纳、暂缓或打开终审详情。
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {s.status === 'ACTION' && (
        <div className="decision-actions-box">
          <div className="action-confirm-row">
            <select value={execChoice} onChange={(e) => setExecChoice(e.target.value)}>
              {Object.entries(actions).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              value={execNote}
              onChange={(e) => setExecNote(e.target.value)}
              placeholder="可选：写一句执行备忘…"
            />
            <button
              type="button"
              className="primary"
              disabled={!!busy}
              onClick={() =>
                act('decide', {
                  chairpersonFinalAction: {
                    choice: execChoice,
                    details: execNote.trim() || undefined,
                  },
                })
              }
            >
              <Check />
              确认并归档
            </button>
          </div>
        </div>
      )}

      {s.status === 'CLOSED' && s.chairpersonFinalAction && (
        <div className="decision-closed-bar">
          <span className="closed-status">
            <CheckCircle2 />
            已归档 · {actions[s.chairpersonFinalAction.choice] ?? s.chairpersonFinalAction.choice}
            {s.chairpersonFinalAction.details
              ? '（' + sanitizeText(s.chairpersonFinalAction.details) + '）'
              : ''}
          </span>
          <div className="row">
            <button type="button" onClick={() => change({ tab: 'final' })}>
              <Download />
              导出文书 / 揭封预判
            </button>
            <button type="button" onClick={() => change({ tab: 'archive' })}>
              <BookOpen />
              历史档案
            </button>
          </div>
        </div>
      )}

      <details className="procedure-details">
        <summary>
          <ChevronRight className="summary-chevron" />
          程序明细（综合表决与顾问意见）
        </summary>
        <div className="procedure-body">
          <div className="procedure-stats">
            <span>应到 {s.limits.total} 人</span>
            <span>通过线 {s.limits.pass} 票</span>
            <span>复议锁定线 {s.limits.override} 票</span>
          </div>
          <div className="vote-chips">
            {s.participants.map((m) => {
              const vs = m.voteStatus ?? (m.ballot ? m.ballot.choice : m.absent ? 'ABSENT' : 'NOT_VOTED')
              return (
                <span key={m.alias} className={'vote-chip ' + vs.toLowerCase()}>
                  <VoteBadgeIcon statusKey={vs} />
                  <span>
                    {m.seat || m.alias} · {VOTE_STATUS_LABELS[vs] ?? vs}
                  </span>
                </span>
              )
            })}
          </div>
          {s.participants
            .filter((m) => m.ballot?.reservation)
            .map((m) => (
              <p className="reservation-line" key={m.alias}>
                <b>{m.seat || m.alias} 补充提醒：</b>
                {sanitizeText(m.ballot?.reservation)}
              </p>
            ))}
          <div className="procedure-links">
            <button type="button" onClick={() => change({ tab: 'diff' })}>
              <FileText />
              查看方案演进对照
            </button>
            <button type="button" onClick={() => change({ tab: 'final' })}>
              <Vote />
              揭封会前预判与完整记录
            </button>
          </div>
        </div>
      </details>
    </section>
  )
}

function Message({ m, s }: { m: Chat; s: Snap }) {
  const idn = useNames()
  const { alias, kind: k, model, payload: v } = m

  if (k === 'STAGE') {
    const stageKey = String(v)
    return (
      <div className="divider" data-stage={stageKey}>
        {STAGE_LABELS[stageKey] ?? '阶段推进'}
      </div>
    )
  }

  if (k === 'STAGE_SKIPPED') {
    const stageKey = String(v.stage ?? '')
    return (
      <div className="divider skipped-divider" data-stage={stageKey}>
        已跳过{STAGE_LABELS[stageKey] ?? '该阶段'} · {sanitizeText(v.reason)}
      </div>
    )
  }

  if (k === 'CLARIFY_ASK') {
    // Active clarify card is rendered interactively below; past clarify asks render compactly
    if (s.status === 'CLARIFYING' && s.clarify?.round === v.round) return null
    return (
      <div className="talk" data-stage="CLARIFY_LOOP">
        <div className="avatar t0">
          <HelpCircle />
        </div>
        <div className="bubblewrap">
          <div className="byline">
            <b>{idn.moderatorTitle}</b>
            <span className="tag-pill">{MSG_TAG_LABELS[k]}</span>
          </div>
          <div className="bubble moderator">
            <p>{sanitizeText(v.summary)}</p>
            {v.questions?.map((q, idx) => (
              <div key={q.id} className="past-clarify-q">
                {idx + 1}. {sanitizeText(q.question)}
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (k === 'CLARIFY_ANSWER') {
    return (
      <div className="talk self" data-stage="CLARIFY_LOOP">
        <div className="avatar t0">
          <Mic />
        </div>
        <div className="bubblewrap">
          <div className="byline">
            <b>{idn.me}</b>
            <span className="tag-pill">{MSG_TAG_LABELS[k]}</span>
          </div>
          <div className="bubble">
            {(v.answers ?? []).map((a, idx) => (
              <div className="answer-item" key={idx}>
                <div className="answer-q">{sanitizeText(a.question)}</div>
                <div className="answer-a">{sanitizeText(a.answer)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (k === 'MAGI_UNAVAILABLE') return <div className="divider">{sanitizeText(v.reason)}</div>

  if (k === 'MAGI')
    return (
      <section className="special">
        <h2>
          <Scale />
          MAGI 三贤人专项裁断 <Cite id={v.id} />
        </h2>
        <b>
          {sanitizeText(v.question)} · {sanitizeText(v.verdict)}
        </b>
        {v.confidence != null && (
          <p>
            置信度 {Math.round(v.confidence * 100)}% · {v.status === 'completed' ? '已完成' : '降级结果'}
          </p>
        )}
        {v.consensus?.map((x) => (
          <p key={'c' + x}>共识 · {sanitizeText(x)}</p>
        ))}
        {v.disagreements?.map((x) => (
          <p key={'r' + x}>风险 · {sanitizeText(x)}</p>
        ))}
        {v.blindSpots?.map((x) => (
          <p key={'b' + x}>待补充 · {sanitizeText(x)}</p>
        ))}
        {v.childSessionIds && (
          <details style={{ overflowWrap: 'anywhere' }}>
            <summary>排名与会话溯源</summary>
            <p>
              {v.key} · {v.parentSessionId}
            </p>
            {v.rankings?.map((r) => (
              <p key={r.unit}>
                #{r.rank} {r.unit} · {r.score.toFixed(2)}
              </p>
            ))}
            {Object.entries(v.childSessionIds).map(([phase, ids]) => (
              <div key={phase}>
                {Object.entries(ids).map(([name, id]) => (
                  <p key={name}>
                    {phase === 'independent' ? '独立表决' : '匿名互评'} · {name} · {id}
                  </p>
                ))}
              </div>
            ))}
          </details>
        )}
        {v.opinions.map((o) => (
          <p key={o.unit}>
            {o.unit} · {o.stance}　{sanitizeText(o.reason)}
          </p>
        ))}
      </section>
    )

  if (k === 'FLAG_REVIEW' && !v.flags?.length) return null

  const self = k === 'SELF'
  const member = s.participants.find((a) => a.alias === alias)
  const name = self
    ? idn.me
    : alias
      ? member?.seat || alias
      : k === 'EVIDENCE'
        ? idn.researcherTitle
        : idn.moderatorTitle
  const tone = alias ? Number(alias.slice(-1)) : 0

  return (
    <div className={'talk ' + (self ? 'self' : '')} data-author={alias}>
      <div className={'avatar t' + tone}>
        {self ? (
          <Mic />
        ) : alias ? (
          member?.seat?.slice(0, 1) || alias.slice(-2)
        ) : k === 'EVIDENCE' ? (
          <BookOpen />
        ) : (
          <FileText />
        )}
      </div>
      <div className="bubblewrap">
        <div className="byline">
          <b>{name}</b>
          {member?.seat && alias && <span className="alias-sub">{alias}</span>}
          <span className="tag-pill">{MSG_TAG_LABELS[k] ?? k}</span>
          {model && <code>{model}</code>}
        </div>
        <div className={'bubble ' + (!alias ? 'moderator' : '')}>
          {k === 'EVIDENCE' ? (
            <details open>
              <summary>调研简报与参考引用</summary>
              <p>{sanitizeText(v.brief)}</p>
              <div className="cite-row">
                {s.evidence
                  .filter((x) => !x.evidence_id.startsWith('MAGI-'))
                  .map((x) => (
                    <Cite key={x.evidence_id} id={x.evidence_id} />
                  ))}
              </div>
            </details>
          ) : k === 'PROPOSAL_STD' ? (
            <ProposalStructuredView
              goal={v.goal}
              facts={v.standardizedText}
              constraints={v.constraints}
              candidates={v.candidates}
              tier={s.tier}
              type={s.proposal?.type}
              research={v.research}
              needsResearch={v.needsResearch}
              researchReason={v.researchReason}
            />
          ) : k === 'ANCHOR' ? (
            <div className="structured-msg">
              <div className="msg-lead">
                <strong>{sanitizeText(v.angle)}</strong>
              </div>
              <p>
                <span className="msg-label">关键权衡：</span>
                <Inline value={v.keyDoubt} />
              </p>
              <p>
                <span className="msg-label">初步建议：</span>
                <Inline value={v.openQuestion} />
              </p>
            </div>
          ) : self || k === 'BLACKBOX_MSG' ? (
            <div className="structured-msg">
              <div className="msg-reply">
                <Inline value={v.reply} />
              </div>
              <div className="msg-claim">
                <Inline value={v.claim} />
              </div>
              <p className="msg-reason">
                <Inline value={v.reason} />
              </p>
              {v.NEED_FACT && (
                <div className="need-fact-chip">待确认信息：{sanitizeText(v.NEED_FACT)}</div>
              )}
              {self && (
                <details className="self-detail">
                  <summary>已以匿名代号 {alias} 加入讨论</summary>
                  <div>原话：{sanitizeText(v.raw)}</div>
                  <div>转译：{sanitizeText(v.claim)}</div>
                </details>
              )}
            </div>
          ) : k === 'MEMBER_PLAN' ? (
            <div className="structured-msg">
              <div className="msg-claim">
                <Inline value={v.method} />
              </div>
              {v.amendments
                .filter((x) => x !== v.method)
                .map((x, i) => (
                  <p key={i}>
                    • <Inline value={x} />
                  </p>
                ))}
              <div className="cite-row">
                {v.citations.map((x) => (
                  <Cite key={x} id={x} />
                ))}
              </div>
              <Flags flags={v.flags} />
            </div>
          ) : k === 'FLAG_REVIEW' ? (
            <Flags flags={v.flags} />
          ) : k === 'VETO_MOTION' ? (
            <div>
              {v.choice === 'REPAIR' ? '支持按意见修补' : '主张维持原方案'} · {sanitizeText(v.reason)}
            </div>
          ) : k === 'ABSENT' ? (
            <div className="absent-note">
              <AlertCircle />
              <span>该席位本轮未能及时返回有效意见，系统已继续推进流程。</span>
            </div>
          ) : (
            <div className="structured-msg">
              {v.headline && (
                <div className="msg-lead">
                  <strong>{sanitizeText(v.headline)}</strong>
                </div>
              )}
              <Inline value={v.body} />
              <div className="mt-3">
                <button type="button" onClick={() => change({ tab: 'diff' })}>
                  查看方案修改对照
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function CouncilFloorView({ s, interrupt }: { s: Snap; interrupt: () => void }) {
  const idn = useNames()
  const { act, busy, drafts, done } = useBoard()
  const [text, T] = useState(''),
    [question, Q] = useState(''),
    [magi, M] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [s.chat.length, drafts.length, s.status])

  const entry = s.status === 'ENTRY'
  const running = s.status === 'RUNNING'
  const clarifying = s.status === 'CLARIFYING' && !!s.clarify
  const waiting = s.participants.filter((p) => !done[p.alias]).map((p) => p.seat || p.alias)
  const showConclusion =
    !!s.committeeResolution || (!!s.draft && ['FINAL', 'ACTION', 'CLOSED'].includes(s.status))

  return (
    <div className="hall">
      <div className="topic-bar">
        <div className="topic-title-wrap">
          <strong>{sanitizeText(s.title ?? s.facts.split('\n')[0])}</strong>
          <span className="topic-meta">
            {formatTier(s.tier, s.participants.length)} · {status[s.status] ?? s.status}
          </span>
        </div>
        <div className="topic-actions">
          <button type="button" onClick={() => change({ tab: 'diff' })}>
            <FileText />
            方案演进
          </button>
          {showConclusion && (
            <button type="button" onClick={() => change({ tab: 'final' })}>
              <Vote />
              揭封与终审
            </button>
          )}
        </div>
      </div>

      <div className="flow">
        <div className="divider" data-stage="SUBMIT_SPLIT">
          <ShieldCheck /> 议案已提交 · 会前预判已本地加密封存
        </div>

        {s.chat.map((m) => (
          <Message key={m.id} m={m} s={s} />
        ))}

        {drafts.map((m) => (
          <Message key={m.id} m={m} s={s} />
        ))}

        {clarifying && <ClarifyCard s={s} />}

        {s.budgetPaused && s.status === 'PAUSED_BY_HUMAN' && (
          <section className="budget-pause-card">
            <AlertTriangle />
            <div>
              <strong>已达到 Token 提醒阈值</strong>
              <p>
                本次会话已用 {s.tokens.toLocaleString()} Token（提醒线 {s.limits.tokens.toLocaleString()}
                ）。点击继续即可完成剩余步骤并输出最终决策建议。
              </p>
            </div>
            <button
              type="button"
              className="primary"
              disabled={!!busy}
              onClick={() => act('advance', { runMode: s.runMode })}
            >
              继续完成决策
            </button>
          </section>
        )}

        {showConclusion && <DecisionSummaryCard s={s} />}

        {running && (
          <div className="thinking">
            <span className="thinking-dots" />
            <span>
              {['BLIND_ANCHOR', 'BLACKBOX_DISCUSS'].includes(s.stage) ||
              ['plans', 'vote', 'motion'].includes(s.step)
                ? (waiting.length ? waiting.join('、') : '顾问团') + ' 正在研判…'
                : s.stage === 'RESEARCH_EVIDENCE'
                  ? idn.researcherTitle + '正在整理公开参考资料…'
                  : s.stage === 'CLARIFY_LOOP'
                    ? idn.moderatorTitle + '正在排查关键信息缺口…'
                    : idn.moderatorTitle + '正在整理本轮结论…'}
            </span>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <div className="composer">
        {entry && s.inquiry > 0 && s.draft?.conflicts?.length ? (
          <p className="composer-hint">聚焦分歧：{s.draft.conflicts.map(sanitizeText).join('、')}</p>
        ) : null}
        {entry && (
          <textarea
            rows={2}
            value={text}
            onChange={(e) => T(e.target.value)}
            placeholder="输入你的想法，经主持人去身份转译后匿名参与讨论…"
          />
        )}
        <div className="composer-bar">
          {s.canConsult && (entry || s.status === 'PAUSED_BY_HUMAN') && (
            <button type="button" onClick={() => M(true)}>
              <Scale />
              召唤 MAGI 裁断
            </button>
          )}
          {entry ? (
            <div className="row right">
              <button type="button" disabled={!!busy} onClick={() => act('speak', { action: 'skip' })}>
                跳过发言，直接推进
              </button>
              <button
                type="button"
                disabled={!!busy || !text.trim()}
                className="primary"
                onClick={async () => {
                  if (await act('speak', { action: 'speak', rawText: text })) T('')
                }}
              >
                <ArrowUp />
                提交转译
              </button>
            </div>
          ) : running ? (
            <button type="button" onClick={interrupt}>
              <Pause />
              暂停并插话
            </button>
          ) : s.status === 'PAUSED_BY_HUMAN' ? (
            <div className="row right">
              <button type="button" onClick={interrupt}>
                补充发言
              </button>
              <button
                type="button"
                className="primary"
                disabled={!!busy}
                onClick={() => act('advance', { runMode: s.runMode })}
              >
                继续推进
              </button>
            </div>
          ) : clarifying ? (
            <p className="composer-status">
              <HelpCircle /> 请在上方追问卡片中点选补充，或直接点击「信息够了，直接开始讨论」
            </p>
          ) : showConclusion ? (
            <p className="composer-status">
              <Sparkles /> 结论已生成，可直接在上方《最终决策结论卡》中采纳、调整或归档
            </p>
          ) : (
            <p className="composer-status">
              <MessageSquare /> {status[s.status] ?? s.status}
            </p>
          )}
        </div>
      </div>

      {magi && (
        <Drawer title="召唤 MAGI 专项裁断" close={() => M(false)}>
          <p>仅发送这一个二元判断问题，真实模式下可能产生模型费用。</p>
          <textarea
            rows={3}
            maxLength={600}
            value={question}
            placeholder="例如：关键前提是否成立？"
            onChange={(e) => Q(e.target.value)}
          />
          <button
            type="button"
            className="primary"
            disabled={!!busy || !question.trim()}
            onClick={async () => {
              if (await act('magi', { question })) {
                M(false)
                Q('')
              }
            }}
          >
            提交裁断
          </button>
        </Drawer>
      )}
    </div>
  )
}
