import { schedule } from '@yinkai/core/charter-engine'
import { useNames } from './state'
import { useState, useEffect } from 'react'
import {
  Plus,
  BookOpen,
  Pause,
  Square,
  Eye,
  EyeOff,
  Check,
  X,
  MessageCircle,
  PanelRightOpen,
  MessagesSquare,
  AlertTriangle,
  Gauge,
} from 'lucide-react'
import { api, change, state, stream, useBoard, status, type Snap } from './state'
import { Drawer, Evidence } from './common'
import { NewSessionView, ConfirmationDrawer } from './council'
import { CouncilFloorView } from './chat'
import { DraftDiffView, FinalizeView, ArchiveView } from './results'
import {
  FLOW_STAGES,
  TASK_LABELS,
  CODE_LABELS,
  BUDGET_POLICY_LABELS,
  sanitizeText,
} from './displayLabels'
import type { SettingsData } from './settings'

function formatTokens(n: number) {
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k'
  return String(n)
}

export function App() {
  const { s, id, rows, act, open, tab, mode, mock, god, error, busy, evidence, refresh } = useBoard()
  const [ready, R] = useState(false),
    [info, I] = useState(false),
    [pause, P] = useState(''),
    [text, T] = useState(''),
    [category, F] = useState('fact'),
    [hidden, H] = useState(false)

  useEffect(() => {
    const load = () =>
      api<SettingsData>('settings')
        .then(({ value: v }) => {
          change({
            counts: (['L1', 'L2', 'L3'] as const).map((t) => schedule(t, v.preferred, v.members).length),
            identity: v.identity,
            mock: v.mock,
            defaultTier: v.tier,
            ...(!state().id ? { mode: v.mode } : {}),
          })
          R(true)
          void state().refresh()
        })
        .catch((e) => change({ error: String(e) }))
    void load()
    window.addEventListener('yk-settings', load)
    return () => window.removeEventListener('yk-settings', load)
  }, [])

  useEffect(() => {
    void state().sync()
    const timer = setInterval(() => void state().sync(), 15000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => stream(id), [id, god])
  useEffect(() => {
    P('')
    T('')
    H(false)
  }, [id])
  useEffect(() => {
    H(false)
  }, [s?.pendingConfirmation?.kind, s?.version])

  const identity = useNames()
  const running = s?.status === 'RUNNING'
  const ratio = s ? s.tokens / s.limits.tokens : 0
  const gate = !!s?.pendingConfirmation && s.status === 'AWAITING_CONFIRM'
  const skipped = new Set(s?.skippedStages ?? [])
  const completed = new Set(s?.completedStages ?? [])
  const currentIdx = s
    ? s.stage === 'CLOSED' || s.stage === 'AWAITING_CHAIRPERSON'
      ? FLOW_STAGES.length
      : FLOW_STAGES.findIndex((x) => x.key === s.stage)
    : -1

  function interrupt(k: string) {
    P(k)
    if (running) void act('pause', { kind: k })
  }

  function jumpToStage(stageKey: string) {
    const flow = document.querySelector('.yk .flow') || document.querySelector('.flow')
    const el = flow?.querySelector<HTMLElement>(`[data-stage="${stageKey}"]`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const showStepper = !!s && tab !== 'new' && tab !== 'archive'
  const hasDrawer =
    (!!s && (tab === 'diff' || tab === 'final')) ||
    (info && !!s) ||
    (!!s && gate && !hidden && tab !== 'archive') ||
    (!!s && !!evidence) ||
    !!pause

  return (
    <div className="yk-shell">
      <header className="yk-header">
        <div className="header-row-1">
          <div className="nav-cluster">
            <div className="seg nav-seg">
              <button
                type="button"
                className={tab !== 'new' && tab !== 'archive' ? 'selected' : ''}
                onClick={() => change({ tab: 'floor' })}
              >
                <MessagesSquare />
                议事大厅
              </button>
              <button type="button" className={tab === 'new' ? 'selected' : ''} onClick={() => open('')}>
                <Plus />
                新建议案
              </button>
              <button
                type="button"
                className={tab === 'archive' ? 'selected' : ''}
                onClick={() => change({ tab: 'archive' })}
              >
                <BookOpen />
                历史档案
              </button>
            </div>
            <select
              className="session-select"
              aria-label="切换会话"
              value={id}
              onChange={(e) => open(e.target.value)}
            >
              <option value="">选择或新建议案…</option>
              {rows.map((r) => (
                <option key={r.sessionId} value={r.sessionId}>
                  {sanitizeText(r.title)} · {status[r.status] ?? r.status}
                </option>
              ))}
            </select>
          </div>

          <div className="status-cluster">
            <span className={'mode-pill ' + ((s?.useMock ?? mock) ? 'amber' : 'mint')}>
              {(s?.useMock ?? mock) ? '演示模式' : '实时模式'}
            </span>

            {s && (
              <button
                type="button"
                className={'pill-btn budget-pill ' + (ratio >= 1 ? 'warn-strong' : ratio >= 0.8 ? 'warn' : '')}
                title="查看用量与耗时明细"
                onClick={() => I(true)}
              >
                {ratio >= 0.8 ? <AlertTriangle /> : <Gauge />}
                <span>
                  {formatTokens(s.tokens)} / {formatTokens(s.limits.tokens)}
                </span>
              </button>
            )}

            {s && (
              <button
                type="button"
                className="pill-btn"
                onClick={() => {
                  change({ god: !god, drafts: [], s: undefined, done: {}, evidence: undefined })
                  void state().refresh()
                }}
                title={god ? '当前展示顾问名称与模型，点击切换黑箱匿名视角' : '当前匿名视角，点击切换完整上帝视角'}
              >
                {god ? <Eye /> : <EyeOff />}
                {god ? '上帝视角' : '黑箱视角'}
              </button>
            )}

            {running && (
              <div className="live-controls">
                <button type="button" className="pill-btn" onClick={() => interrupt('soft')}>
                  <Pause />
                  暂停
                </button>
                <button type="button" className="pill-btn danger-ghost" onClick={() => interrupt('hard')}>
                  <Square />
                  中止
                </button>
              </div>
            )}

            {gate && (
              <button
                type="button"
                className="primary pill-btn"
                onClick={() => {
                  change({ tab: 'floor' })
                  H(false)
                }}
              >
                <PanelRightOpen />
                去确认
              </button>
            )}

            {s && ['FINAL', 'ENTRY'].includes(s.status) && (
              <button type="button" className="pill-btn" onClick={() => P('soft')}>
                <MessageCircle />
                补充插话
              </button>
            )}
          </div>
        </div>

        {showStepper && (
          <div className="header-row-2">
            <div className="stepper" role="navigation" aria-label="议事进度">
              {FLOW_STAGES.map((st, idx) => {
                const isSkipped = skipped.has(st.key)
                const isCurrent =
                  s.stage === st.key && s.status !== 'CLOSED' && s.status !== 'CANCELLED'
                const isDone =
                  !isSkipped &&
                  !isCurrent &&
                  (completed.has(st.key) || (currentIdx > idx && !isSkipped && st.key !== 'CLARIFY_LOOP'))
                const stateClass = isSkipped
                  ? 'skipped'
                  : isCurrent
                    ? 'current'
                    : isDone
                      ? 'completed'
                      : 'pending'
                return (
                  <button
                    key={st.key}
                    type="button"
                    className={'step-item ' + stateClass}
                    disabled={!isDone && !isCurrent}
                    onClick={() => jumpToStage(st.key)}
                    title={
                      isSkipped
                        ? `${st.label}：已跳过`
                        : isDone
                          ? `点击定位到「${st.label}」`
                          : st.label
                    }
                  >
                    <span className="step-dot">
                      {isDone ? (
                        <Check />
                      ) : isCurrent ? (
                        <i className="pulse-dot" />
                      ) : isSkipped ? (
                        '—'
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <span className="step-label">{st.label}</span>
                    {isSkipped && <em className="skip-tag">已跳过</em>}
                  </button>
                )
              })}
            </div>
            <div className="stepper-right">
              <select
                className="compact-select"
                aria-label="推进节奏"
                value={mode}
                disabled={
                  running ||
                  s.status === 'ACTION' ||
                  s.status === 'CLOSED' ||
                  s.status === 'CANCELLED'
                }
                onChange={(e) => {
                  const runMode = e.target.value as Snap['runMode']
                  void act('advance', { modeOnly: true, runMode })
                }}
              >
                <option value="AUTO_INTERRUPTIBLE">自动推进</option>
                <option value="STEP_BY_STEP">逐阶段暂停</option>
              </select>
            </div>
          </div>
        )}
      </header>

      <div className={'yk-body ' + (hasDrawer ? 'has-drawer' : '')}>
        <main className={s && tab !== 'archive' && tab !== 'new' ? 'room' : 'page-main'}>
          {tab === 'archive' ? (
            <ArchiveView />
          ) : tab === 'new' ? (
            ready && <NewSessionView />
          ) : s ? (
            <CouncilFloorView key={id} s={s} interrupt={() => interrupt('soft')} />
          ) : id ? (
            <div className="empty-state">正在读取会话…</div>
          ) : (
            <section className="welcome-card">
              <h2>议事大厅</h2>
              <p>从上方选择已有会话，或点击「新建议案」开启一次新的科学决策。</p>
              <div className="welcome-list">
                {rows.map((r) => (
                  <button type="button" className="welcome-item" key={r.sessionId} onClick={() => open(r.sessionId)}>
                    <span>{sanitizeText(r.title)}</span>
                    <span className="meta-pill neutral">{status[r.status] ?? r.status}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </main>

        {s && (tab === 'diff' || tab === 'final') && (
          <Drawer
            title={tab === 'diff' ? '方案演进与对照' : '揭封预判与程序明细'}
            close={() => change({ tab: 'floor' })}
            onRefresh={() => void refresh()}
          >
            {tab === 'diff' ? <DraftDiffView s={s} /> : <FinalizeView key={id} s={s} />}
          </Drawer>
        )}

        {info && s && (
          <Drawer title="用量与耗时明细" close={() => I(false)} onRefresh={() => void refresh()}>
            <div className="usage-summary">
              <div>
                <span>已用 Token</span>
                <strong>
                  {s.tokens.toLocaleString()} / {s.limits.tokens.toLocaleString()}
                </strong>
              </div>
              <div>
                <span>当前策略</span>
                <strong>{BUDGET_POLICY_LABELS[s.limits.budgetPolicy ?? 'soft_warn']}</strong>
              </div>
              <div>
                <span>累计耗时</span>
                <strong>{(s.elapsed / 1000).toFixed(1)} 秒</strong>
              </div>
              <div>
                <span>费用估算</span>
                <strong>{s.useMock ? '演示模式无费用' : s.cost ? 'USD ' + s.cost.toFixed(5) : '按宿主计费'}</strong>
              </div>
            </div>
            {s.budgetWarning && (
              <div className="notice amber-notice">
                当前消耗已接近或超出提醒阈值。系统不会中断你的结论产出，你可以随时在设置中调整提醒阈值或策略。
              </div>
            )}
            <div className="usage-list">
              {s.charges.map((c, i) => (
                <div className="usage-row" key={i}>
                  <span className="usage-task">{TASK_LABELS[c.task] ?? c.task}</span>
                  <span className={'usage-code ' + (c.code === 'OK' ? 'mint' : 'amber')}>
                    {CODE_LABELS[c.code] ?? c.code}
                  </span>
                  <span className="usage-tokens">{c.tokens.toLocaleString()} Token</span>
                  {c.model && <code className="usage-model">{c.model}</code>}
                </div>
              ))}
            </div>
          </Drawer>
        )}

        {s && gate && !hidden && tab !== 'archive' && (
          <ConfirmationDrawer s={s} close={() => H(true)} />
        )}

        {s && evidence && <Evidence s={s} id={evidence} />}

        {pause && (
          <Drawer title={pause === 'hard' ? '中止并补充插话' : '暂停并补充插话'} close={() => P('')}>
            <p className="muted-note">
              {running
                ? '正在等待当前发言完成…'
                : '可以随时补充新的背景事实或匿名观点，经' + identity.moderatorTitle + '整理后并入讨论。'}
            </p>
            <label>
              补充类型
              <select value={category} onChange={(e) => F(e.target.value)}>
                <option value="fact">新的客观事实 / 约束条件</option>
                <option value="opinion">匿名个人观点</option>
              </select>
            </label>
            <label>
              补充内容
              <textarea
                placeholder="输入你想补充的情况或想法…"
                rows={5}
                value={text}
                onChange={(e) => T(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={running || !!busy || !text.trim() || gate}
              onClick={async () => {
                if (
                  await act('pause', { kind: pause, interventionText: text, interventionType: category })
                ) {
                  T('')
                  P('')
                }
              }}
            >
              提交给{identity.moderatorTitle}整理
            </button>
          </Drawer>
        )}
      </div>

      {error && (
        <button type="button" className="error-toast" onClick={() => change({ error: '' })}>
          <span>{sanitizeText(error)}</span>
          <X />
        </button>
      )}
    </div>
  )
}
