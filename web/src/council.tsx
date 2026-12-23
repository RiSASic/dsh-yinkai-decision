import { Quick, HistoryPicker, Materials, useImports } from './library'
import { useNames } from './state'
import { useState, useEffect } from 'react'
import {
  ListChecks,
  SlidersHorizontal,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  Check,
  FileCheck2,
  Globe,
  Zap,
} from 'lucide-react'
import { useBoard, change, types, type Snap, type Standard } from './state'
import { Drawer, ProposalStructuredView, SealMark } from './common'
import { RESEARCH_MODE_LABELS, TIER_LABELS, sanitizeText } from './displayLabels'
import type { ResearchMode } from '@yinkai/core/types'

const initial = {
  title: '',
  facts: '',
  idea: '',
  goal: '',
  budget: '',
  deadline: '',
  priority: '',
  seal: '',
}

const example = {
  title: '是否购入一台便携工作站？',
  facts: '每周有 3 天在外办公，现有电脑续航约 3 小时。\n每周约有 2 次视频剪辑任务。',
  idea: '直接购买一台高性能轻薄本，替换现有设备。',
  goal: '减少外出办公中断，提升剪辑效率',
  budget: '12,000 元（含配件）',
  deadline: '下个月出差前',
  priority: '续航 > 性能 > 重量',
  seal: '我偏向直接购买，但可能高估了外出剪辑的频率。',
}

export function NewSessionView() {
  const counts = useBoard((v) => v.counts)
  const imp = useImports(),
    idn = useNames()
  const { mock, mode, act, busy, defaultTier } = useBoard()
  const [form, set] = useState(initial),
    [tier, T] = useState(useBoard.getState().defaultTier),
    [type, P] = useState('SINGLE'),
    [researchMode, setResearchMode] = useState<ResearchMode>(
      useBoard.getState().defaultTier === 'L1' ? 'off' : 'auto',
    ),
    [researchTouched, setResearchTouched] = useState(false),
    [show, S] = useState(false)

  useEffect(() => {
    T(defaultTier)
    if (!researchTouched) setResearchMode(defaultTier === 'L1' ? 'off' : 'auto')
  }, [defaultTier, researchTouched])

  function pickTier(v: string) {
    T(v)
    if (!researchTouched) {
      setResearchMode(v === 'L1' ? 'off' : 'auto')
    }
  }

  function field(key: keyof typeof initial, label: string, placeholder: string, rows = 0) {
    const props = {
      placeholder,
      value: form[key],
      onChange: (e: { target: { value: string } }) => set({ ...form, [key]: e.target.value }),
      required: ['title', 'idea', 'goal', 'seal'].includes(key),
      maxLength: key === 'title' ? 120 : 3000,
    }
    return (
      <label>
        <span>{label}</span>
        {rows ? (
          <textarea
            {...props}
            className={key === 'seal' && !show ? 'masked' : ''}
            rows={rows}
            autoComplete="off"
          />
        ) : (
          <input {...props} />
        )}
      </label>
    )
  }

  return (
    <form
      className="new-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          !mock &&
          !confirm('实时模式将把公开栏与补充讨论内容发送到已配置的模型服务，可能产生费用。确认提交？')
        )
          return
        const payload = {
          title: form.title,
          materials: imp.files,
          predecessorIds: imp.ids,
          objectiveFacts: [form.title, form.facts, ...imp.extras(imp.facts, form.facts), form.idea]
            .filter(Boolean)
            .join('\n'),
          valueConstraints: [
            form.goal,
            ...imp.extras(imp.goal, form.goal),
            form.budget && '预算：' + form.budget,
            form.deadline && '时间限制：' + form.deadline,
            form.priority && '优先级：' + form.priority,
          ]
            .filter(Boolean)
            .join('\n'),
          chairpersonSeal: form.seal,
          proposalType: type,
          tier,
          researchMode,
          fastTrack: tier === 'L1',
          runMode: mode,
          useMock: mock,
        }
        S(false)
        if (await act('create', payload)) set(initial)
      }}
    >
      <div className="heading row spread">
        <div>
          <h1>新建决策</h1>
          <p>写清背景与目标，私密封存你的直觉预判；{idn.moderatorTitle}会先帮你补齐盲区再开议。</p>
        </div>
        <button
          type="button"
          onClick={() => {
            set(example)
            change({ mock: true })
            T('AUTO')
            setResearchMode('auto')
            setResearchTouched(false)
            P('SINGLE')
          }}
        >
          <Sparkles />
          一键填入示例议案
        </button>
      </div>

      <div className="import-strip">
        <Materials
          imp={imp}
          fill={(v) =>
            set((f) => ({
              ...f,
              title: v.title,
              facts: v.objectiveFacts,
              idea: v.initialDraft,
              goal: v.valueConstraints,
            }))
          }
        />
        <HistoryPicker imp={imp} />
      </div>

      <div className="columns">
        <section>
          <h2>
            <ListChecks />
            客观事实与初版想法<small>公开</small>
          </h2>
          <Quick
            target="facts"
            auto={imp.facts}
            setAuto={imp.F}
            append={(v) => set((f) => ({ ...f, facts: [f.facts, v].filter(Boolean).join('\n') }))}
          />
          {field('title', '议案标题', '这次需要决定什么？')}
          {field('facts', '背景事实', '每行一项，写清时间、地点、现状等客观情况', 3)}
          {field('idea', '初版想法或纠结选项', '描述你当前考虑的几个选择', 3)}
          <label>
            <span>议案类型</span>
            <select value={type} onChange={(e) => P(e.target.value)}>
              {Object.entries(types).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section>
          <h2>
            <SlidersHorizontal />
            价值目标与个人约束<small>公开</small>
          </h2>
          <Quick
            target="constraints"
            auto={imp.goal}
            setAuto={imp.G}
            append={(v) => set((f) => ({ ...f, goal: [f.goal, v].filter(Boolean).join('\n') }))}
          />
          {field('goal', '最想达成什么', '这次决定你最看重的结果是什么？', 3)}
          {field('budget', '预算上限（选填）', '可投入的资金或资源上限')}
          {field('deadline', '时间死线（选填）', '最晚必须完成或做决定的时间')}
          {field('priority', '优先级排序（选填）', '例如：不迟到 > 吃饱 > 省事', 2)}
        </section>

        <section className="private">
          <h2>
            <LockKeyhole />
            会前主观预判<small>私密</small>
          </h2>
          <SealMark />
          <div className="row spread">
            <strong>{idn.me}专属封存</strong>
            <button type="button" className="textBtn" onClick={() => S(!show)}>
              {show ? <EyeOff /> : <Eye />}
              {show ? '隐藏' : '显示'}
            </button>
          </div>
          {field('seal', '你的直觉、倾向与预期', '如果现在立刻做决定，你会怎么选？', 4)}
          <div className="notice">
            <LockKeyhole />
            <div>
              本地加密封存，讨论全程任何 AI 不可见。
              <p>仅在最终决策时由你揭封，帮你看清直觉与客观分析的差距。</p>
            </div>
          </div>
        </section>
      </div>

      <section className="submit-panel">
        <div className="submit-row">
          <div className="control-group">
            <span className="group-label">决策档位</span>
            <div className="seg">
              {(['AUTO', 'L1', 'L2', 'L3'] as const).map((v, i) => (
                <button
                  type="button"
                  className={tier === v ? 'selected' : ''}
                  key={v}
                  onClick={() => pickTier(v)}
                >
                  {i === 0 ? TIER_LABELS.AUTO : `${TIER_LABELS[v]} · ${counts[i - 1]}席`}
                </button>
              ))}
            </div>
            {tier === 'L1' && (
              <span className="fast-track-hint">
                <Zap />
                轻决策快通道：追问补全 → 两位顾问研判 → 快速出结论
              </span>
            )}
          </div>

          <div className="control-group">
            <span className="group-label">
              <Globe />
              外部网络调研
            </span>
            <div className="seg" role="radiogroup" aria-label="外部网络调研">
              {(['off', 'auto', 'force'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  className={researchMode === m ? 'selected' : ''}
                  onClick={() => {
                    setResearchMode(m)
                    setResearchTouched(true)
                  }}
                >
                  {RESEARCH_MODE_LABELS[m].label}
                </button>
              ))}
            </div>
            <span className="group-hint">{RESEARCH_MODE_LABELS[researchMode].hint}</span>
          </div>
        </div>

        <div className="submit-footer">
          <label className="switch">
            <input type="checkbox" checked={mock} onChange={(e) => change({ mock: e.target.checked })} />
            <span>
              {mock ? '演示模式（本地模拟，零费用）' : '实时模式（调用真实模型）'}
            </span>
          </label>
          <button className="primary big" disabled={!!busy}>
            {busy ? '正在加密立案…' : '封存预判并提交议案'}
            <ArrowRight />
          </button>
        </div>
      </section>
    </form>
  )
}

export function ConfirmationDrawer({ s, close }: { s: Snap; close: () => void }) {
  const gate = s.pendingConfirmation!,
    r = gate.result,
    { act, busy } = useBoard()
  const [edit, set] = useState('')
  const idn = useNames()
  const label = {
    PROPOSAL: '立案确认',
    ANON_SPEECH: '匿名发言确认',
    VETO_REASON: '否决理由确认',
    INTERVENTION: '插话整理确认',
  }[gate.kind]
  const speech = (r as Standard).speech
  const isProposal = gate.kind === 'PROPOSAL' && 'tier' in r

  return (
    <Drawer title={idn.moderatorTitle + ' · ' + label} close={close}>
      <p className="muted-note">请核对整理结果，确认无误后即正式生效并进入下一步。</p>

      {isProposal ? (
        <ProposalStructuredView
          goal={r.goal}
          facts={r.standardizedText}
          constraints={r.constraints}
          candidates={r.candidates}
          tier={r.tier}
          type={r.type}
          research={r.research}
          needsResearch={r.needsResearch}
          researchReason={r.researchReason}
        />
      ) : (
        <div className="pair">
          <div>
            <h3>你的原始表述</h3>
            <pre>{sanitizeText(gate.rawText)}</pre>
          </div>
          <div>
            <h3>{idn.moderatorTitle}整理后内容</h3>
            <pre>
              {sanitizeText(
                speech ? [speech.reply, speech.claim, speech.reason].join('\n') : r.standardizedText,
              )}
            </pre>
          </div>
        </div>
      )}

      <div className="notice">
        <FileCheck2 />
        <span>{sanitizeText(r.diffNotes)}</span>
      </div>

      <label>
        <span>如需修改，直接写一句调整意见</span>
        <textarea
          rows={3}
          placeholder="例如：补充一个备选方案，或改用轻决策档位…"
          value={edit}
          onChange={(e) => set(e.target.value)}
        />
      </label>

      <div className="row">
        <button
          type="button"
          disabled={!!busy}
          className="primary"
          onClick={() => act('confirm', { action: 'approve' })}
        >
          <Check />
          确认生效
        </button>
        <button
          type="button"
          disabled={!!busy || !edit.trim()}
          onClick={async () => {
            if (await act('confirm', { action: 'edit', editInstruction: edit })) set('')
          }}
        >
          要求重写
        </button>
        <button type="button" disabled={!!busy} onClick={() => act('confirm', { action: 'cancel' })}>
          撤回
        </button>
      </div>
    </Drawer>
  )
}
