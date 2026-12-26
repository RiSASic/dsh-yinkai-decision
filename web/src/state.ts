import { modern, user } from '@yinkai/core/methodology'
import { create } from 'zustand'
import type {
  Session,
  Draft,
  Ballot,
  Gate,
  Standard,
  Resolution,
  ClarifyQuestion,
  ClarifyAnswer,
  BudgetPolicy,
  Stage,
} from '@yinkai/core/types'
import { FLOW_STAGES, STATUS_LABELS, ACTION_LABELS, PROPOSAL_TYPE_LABELS } from './displayLabels'

export type { Draft, Standard, Resolution, ClarifyQuestion, ClarifyAnswer, BudgetPolicy, Stage }

export function useNames() {
  const i = useBoard((v) => v.identity)
  return { ...i, me: user(i) }
}

export const stages = FLOW_STAGES.map((x) => x.key)
export const names = FLOW_STAGES.map((x) => x.label)
export const status = STATUS_LABELS
export const actions = ACTION_LABELS
export const types = PROPOSAL_TYPE_LABELS

export const role: Record<string, string> = {
  moderator: '主持人',
  researcher: '调研员 · 正向',
  reverse: '调研员 · 反向',
  dialectical: '辩证顾问',
  rules_bottomline: '底线合规顾问',
  strategic: '战略顾问',
  systemic: '系统顾问',
  historical: '历史顾问',
  innovative: '创新顾问',
}

export type Row = {
  sessionId: string
  title: string
  status: string
  stage: string
  tier: string
  result?: string
  useMock: boolean
}

declare const __YK_NATIVE__: boolean
export const native = typeof __YK_NATIVE__ !== 'undefined' && __YK_NATIVE__
export const base = native ? '/yinkai/api/' : '/api/'

export type Chat = {
  kind: string
  id: number
  stage: string
  alias?: string
  model?: string
  payload: ChatPayload
}

type ChatPayload = {
  angle: string
  keyDoubt: string
  openQuestion: string
  claim: string
  reply: string
  reason: string
  raw: string
  brief: string
  standardizedText: string
  goal?: string
  constraints?: string
  candidates?: string[]
  research?: string[]
  needsResearch?: boolean
  researchReason?: string
  diffNotes?: string
  method: string
  amendments: string[]
  flags: Session['flags']
  citations: string[]
  body: string
  headline?: string
  actionSteps?: string[]
  rationale?: string
  fallbackPlan?: string
  question: string
  confidence?: number
  key?: string
  status?: string
  blindSpots?: string[]
  disagreements?: string[]
  consensus?: string[]
  childSessionIds?: Record<string, Record<string, string>>
  parentSessionId?: string
  rankings?: { unit: string; score: number; rank: number }[]
  opinions: NonNullable<Session['magi']>[number]['opinions']
  verdict: string
  id: string
  NEED_FACT?: string
  choice: string
  stage?: string
  round?: number
  summary?: string
  questions?: ClarifyQuestion[]
  answers?: ClarifyAnswer[]
}

export type Participant = {
  alias: string
  seat?: string
  model?: string
  ballot?: Ballot
  voteStatus?: 'APPROVE' | 'DEFER' | 'ABSTAIN' | 'ABSENT' | 'NOT_VOTED'
  absent: boolean
}

export type Snap = Omit<Session, 'active' | 'ballots' | 'gate'> & {
  chat: Chat[]
  canConsult: boolean
  participants: Participant[]
  pendingConfirmation?: Gate
  versions: { v0: string; v1?: string; v2?: Draft; v3?: Draft }
  needs: { alias: string; text: string }[]
  motions: { alias: string; choice: string; reason: string }[]
  charges: { task: string; tokens: number; cost: number; model?: string; code: string }[]
  limits: {
    total: number
    quorum: number
    pass: number
    override: number
    tokens: number
    seconds: number
    remand: number
    budgetPolicy?: BudgetPolicy
  }
  tally?: { present: number; rounds: Record<string, number>[]; blockers: string[] }
}

export type Tab = 'new' | 'floor' | 'diff' | 'final' | 'archive'

export async function api<T>(path: string, data?: unknown): Promise<T> {
  const r = await fetch(
    base + path,
    data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {},
  )
  if (!r.ok) throw Error((await r.json()).error ?? '服务暂不可用')
  return r.json()
}

type State = {
  counts: number[]
  identity: typeof modern
  drafts: Chat[]
  defaultTier: string

  id: string
  s?: Snap
  rows: Row[]
  tab: Tab
  mode: Session['runMode']
  mock: boolean
  god: boolean
  error: string
  online: boolean
  busy: number
  done: Record<string, string>
  evidence?: string
  refresh: () => Promise<void>
  open: (id: string) => void
  act: (route: string, data: unknown) => Promise<boolean>
  sync: () => Promise<void>
}

let seq = 0
export const useBoard = create<State>((set, get) => ({
  counts: [2, 4, 6],
  identity: modern,
  id: '',
  defaultTier: 'AUTO',
  drafts: [],
  rows: [],
  tab: 'new',
  mode: 'AUTO_INTERRUPTIBLE',
  mock: true,
  god: false,
  error: '',
  online: false,
  busy: 0,
  done: {},
  async sync() {
    try {
      set({ rows: await api<Row[]>('sessions'), online: true })
    } catch {
      set({ online: false, error: '工作台服务连接失败' })
    }
  },
  open(id) {
    set({
      id,
      s: undefined,
      tab: id ? 'floor' : 'new',
      done: {},
      drafts: [],
      evidence: undefined,
      error: '',
      god: false,
    })
    void get().refresh()
  },
  async refresh() {
    const { id, god } = get()
    if (!id) return
    const ticket = ++seq
    try {
      const s = await api<Snap>('sessions/' + id + '?view=' + (god ? 'god' : 'blackbox'))
      if (get().id !== id || ticket !== seq || god !== get().god) return
      const { s: prev, tab } = get()
      const jumpFloor =
        tab !== 'archive' &&
        prev &&
        prev.status !== s.status &&
        ['ENTRY', 'CLARIFYING'].includes(s.status)
      set({
        s,
        drafts: prev?.version === s.version ? get().drafts : [],
        mode: s.runMode,
        online: true,
        tab: jumpFloor ? 'floor' : tab,
        done: prev?.step !== s.step ? {} : get().done,
      })
    } catch (err) {
      if (get().id === id) set({ error: String(err) })
    }
  },
  async act(route, data) {
    const { id } = get()
    set((v) => ({ busy: v.busy + 1, error: '' }))
    try {
      const result = await api<{ id: string }>(
        route === 'create' ? 'sessions' : 'sessions/' + id + '/' + route,
        data,
      )
      if (route === 'create') get().open(result.id)
      await Promise.all([get().sync(), get().refresh()])
      return true
    } catch (e) {
      set({ error: String(e) })
      await get().refresh()
      return false
    } finally {
      set((v) => ({ busy: v.busy - 1 }))
    }
  },
}))

export const change = useBoard.setState
export const state = useBoard.getState

export function stream(id: string) {
  if (!id) return
  const es = new EventSource(
    base + 'sessions/' + id + '/stream?view=' + (state().god ? 'god' : 'blackbox'),
  )
  es.addEventListener('chat:message', (event) => {
    const data = JSON.parse(event.data).args[0]
    if (state().id === id)
      change((v) => ({
        drafts: [...v.drafts, { ...data, id: -1 - v.drafts.length, stage: v.s?.stage }],
      }))
  })
  es.onerror = () => change({ online: false })
  es.onopen = () => change({ online: true })
  for (const event of [
    'stage:changed',
    'gate:awaiting_confirm',
    'budget:warning',
    'session:paused',
    'session:closed',
    'checkpoint',
    'snapshot',
  ])
    es.addEventListener(event, () => {
      void state().refresh()
      void state().sync()
    })
  es.addEventListener('wave:member_done', (event) => {
    const {
      args: [key, task, value],
    } = JSON.parse(event.data)
    change((v) => ({ done: { ...v.done, [key]: task + ' ' + value } }))
  })
  return () => es.close()
}
