import { useEffect, type ReactNode } from 'react'
import { X, ShieldCheck, RefreshCw, Compass, Target, ListOrdered, Search } from 'lucide-react'
import { change, type Snap } from './state'
import { FLAG_LEVEL_LABELS, PROPOSAL_TYPE_LABELS, formatTier, sanitizeText } from './displayLabels'

export function Drawer({
  title,
  close,
  onRefresh,
  children,
}: {
  title: string
  close: () => void
  onRefresh?: () => void
  children: ReactNode
}) {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])
  return (
    <div
      className="drawer-shell"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <aside className="drawer-panel" role="dialog" aria-label={title}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <div className="drawer-actions">
            {onRefresh && (
              <button type="button" className="icon-btn" onClick={onRefresh} aria-label="刷新" title="刷新">
                <RefreshCw />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={close} aria-label="关闭" title="关闭">
              <X />
            </button>
          </div>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  )
}

export function Flags({ flags }: { flags: Snap['flags'] }) {
  if (!flags?.length) return null
  return (
    <div className="flags-list">
      {flags.map((f, i) => (
        <div className={'flag ' + f.level} key={i}>
          <span className="flag-badge">{FLAG_LEVEL_LABELS[f.level] ?? f.level}</span>
          <span>{sanitizeText(f.reason)}</span>
        </div>
      ))}
    </div>
  )
}

export function Cite({ id }: { id: string }) {
  return (
    <button type="button" className="cite" onClick={() => change({ evidence: id })}>
      [{id}]
    </button>
  )
}

export function Evidence({ s, id }: { s: Snap; id: string }) {
  const item = s.evidence.find((e) => e.evidence_id === id)
  return (
    <Drawer title={'证据原文 · ' + id} close={() => change({ evidence: undefined })}>
      <div className="notice amber-notice">只读参考资料 · 仅作核验依据</div>
      <h3>{sanitizeText(item?.source) || '未命名来源'}</h3>
      <pre>{sanitizeText(item?.originalExcerpt)}</pre>
      <h3>资料局限与提醒</h3>
      <p>{sanitizeText(item?.limitations) || '无补充说明'}</p>
    </Drawer>
  )
}

export function ProposalStructuredView({
  facts,
  goal,
  constraints,
  candidates,
  tier,
  type,
  research,
  needsResearch,
  researchReason,
}: {
  facts?: string
  goal?: string
  constraints?: string
  candidates?: string[]
  tier?: string
  type?: string
  research?: string[]
  needsResearch?: boolean
  researchReason?: string
}) {
  return (
    <div className="proposal-structured">
      {(tier || type) && (
        <div className="proposal-meta-row">
          {tier && <span className="meta-pill">{formatTier(tier)}</span>}
          {type && <span className="meta-pill neutral">{PROPOSAL_TYPE_LABELS[type] ?? type}</span>}
        </div>
      )}
      {goal && (
        <div className="proposal-block">
          <div className="proposal-block-title">
            <Target />
            我的核心目标
          </div>
          <p>{sanitizeText(goal)}</p>
        </div>
      )}
      {facts && (
        <div className="proposal-block">
          <div className="proposal-block-title">
            <Compass />
            背景事实
          </div>
          <p>{sanitizeText(facts)}</p>
        </div>
      )}
      {constraints && (
        <div className="proposal-block">
          <div className="proposal-block-title">
            <ShieldCheck />
            约束与底线
          </div>
          <p>{sanitizeText(constraints)}</p>
        </div>
      )}
      {candidates && candidates.length > 0 && (
        <div className="proposal-block">
          <div className="proposal-block-title">
            <ListOrdered />
            待决定方案
          </div>
          <ul className="candidate-list">
            {candidates.map((c, idx) => (
              <li key={idx}>
                <span className="cand-index">{idx + 1}</span>
                <span>{sanitizeText(c)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="proposal-block subtle">
        <div className="proposal-block-title">
          <Search />
          外部网络调研安排
        </div>
        {needsResearch === false || !research?.length ? (
          <p>{sanitizeText(researchReason) || '本次不开启外部网络调研，直接基于已知事实与补充信息开展讨论。'}</p>
        ) : (
          <ul className="research-list">
            {research.map((item, idx) => (
              <li key={idx}>{sanitizeText(item)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export function SealMark() {
  return (
    <div className="sealMark">
      <svg viewBox="0 0 300 96" aria-hidden="true">
        <defs>
          <pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="300" height="96" fill="url(#dots)" opacity=".32" />
        {[36, 52, 70, 90].map((r, i) => (
          <ellipse
            key={r}
            cx="150"
            cy="48"
            rx={r * 1.42}
            ry={r * 0.48}
            transform={'rotate(' + (i % 2 ? 10 : -10) + ' 150 48)'}
            fill="none"
            stroke="currentColor"
            opacity={0.48 - i * 0.09}
          />
        ))}
        <circle cx="240" cy="52" r="2.5" fill="currentColor" />
        <circle cx="54" cy="28" r="2" fill="currentColor" />
      </svg>
      <ShieldCheck />
    </div>
  )
}
