import { z } from 'zod'
import { type Seat } from './methodology.js'
export const text = z.string().trim().min(1),
  tier = z.enum(['L1', 'L2', 'L3']),
  seat = z
    .string()
    .regex(
      /^(dialectical|rules_bottomline|strategic|systemic|historical|innovative|custom_[a-z0-9_-]{1,60})$/,
    ),
  mode = z.enum(['AUTO_INTERRUPTIBLE', 'STEP_BY_STEP']),
  researchMode = z.enum(['off', 'auto', 'force']),
  budgetPolicy = z.enum(['soft_warn', 'pause_before_exceed'])
export type Tier = z.infer<typeof tier>
export type ResearchMode = z.infer<typeof researchMode>
export type BudgetPolicy = z.infer<typeof budgetPolicy>
export const material = z.object({
  kind: z.enum(['C', 'F']),
  source: text.max(300),
  originalExcerpt: text.max(24000),
  limitations: text.max(500),
})
export const input = z.object({
  predecessorIds: z.array(z.uuid()).max(30).optional(),
  materials: z.array(material).max(12).optional(),
  title: text.max(160).optional(),
  useMock: z.boolean().optional(),
  tier: tier.optional(),
  proposalType: z.enum(['SINGLE', 'MUTUALLY_EXCLUSIVE', 'PARALLEL', 'CONDITIONAL']).optional(),
  researchMode: researchMode.optional(),
  fastTrack: z.boolean().optional(),
  skipClarify: z.boolean().optional(),
  objectiveFacts: text,
  valueConstraints: text,
  chairpersonSeal: text,
  runMode: mode.default('AUTO_INTERRUPTIBLE'),
})
export const kind = z.enum(['SINGLE', 'MUTUALLY_EXCLUSIVE', 'PARALLEL', 'CONDITIONAL'])
export const clarifyQuestion = z.object({
  id: text.max(40),
  question: text.max(300),
  options: z.array(text.max(120)).min(2).max(4),
  allowCustom: z.boolean().default(true),
})
export type ClarifyQuestion = z.infer<typeof clarifyQuestion>
export const clarifyResult = z.object({
  needClarify: z.boolean(),
  summary: text.max(300),
  questions: z.array(clarifyQuestion).max(5).default([]),
})
export type ClarifyResult = z.infer<typeof clarifyResult>
export const clarifyAnswer = z.object({
  id: text.max(40),
  question: text.max(300),
  answer: text.max(800),
})
export type ClarifyAnswer = z.infer<typeof clarifyAnswer>
export const standard = z.object({ standardizedText: text, diffNotes: text })
export const proposal = standard.extend({
  goal: text,
  constraints: text,
  type: kind,
  candidates: z.array(text).min(1),
  tier,
  nominees: z.array(seat),
  research: z.array(text).default([]),
  needsResearch: z.boolean().optional(),
  researchReason: z.string().optional(),
})
export const evidence = z.object({
  evidence_id: text,
  source: text,
  originalExcerpt: text,
  limitations: text,
})
export const report = z.object({ brief: text, evidence: z.array(evidence.omit({ evidence_id: true })) })
export const escalation = z.literal('REQUEST_ESCALATION').optional()
export const anchor = z
  .object({ angle: text, keyDoubt: text, openQuestion: text, request: escalation })
  .refine((a) => [...(a.angle + a.keyDoubt + a.openQuestion)].length <= 160, '初步判断过长')
export const speech = z.object({ reply: text.regex(/@M-[0-9]{2}/), claim: text, reason: text })
export const discussion = speech.extend({ NEED_FACT: text.optional(), request: escalation })
export const flag = z.object({ level: z.enum(['BLOCK', 'HOLD', 'WARN', 'INFO']), reason: text })
export const plan = z.object({
  method: text,
  amendments: z.array(text),
  citations: z.array(text).min(1),
  flags: z.array(flag),
  request: escalation,
})
export const draft = z.object({
  type: kind,
  headline: text.optional(),
  actionSteps: z.array(text).optional(),
  rationale: text.optional(),
  fallbackPlan: text.optional(),
  body: text,
  items: z.array(z.object({ id: text, content: text, dependsOn: z.array(text) })).min(1),
  diff: z.array(z.object({ change: text, from: z.array(text).min(1) })).min(1),
  prerequisites: text,
  acceptance: text,
  stopLoss: text,
  prohibitions: z.array(text).optional(),
  conflicts: z.array(text).max(3),
})
export type Draft = z.infer<typeof draft>
export const ballot = z.object({
  choice: z.enum(['APPROVE', 'DEFER', 'ABSTAIN']),
  ids: z.array(text),
  reservation: z.string(),
})
export type Ballot = z.infer<typeof ballot>
export const motion = z.object({ choice: z.enum(['MOTION_OVERRIDE_VETO', 'REPAIR']), reason: text })
export const action = z.object({
  choice: z.enum(['FOLLOW_RESOLUTION', 'EXECUTE_WITH_ADJUSTMENT', 'AUTONOMOUS_OVERRIDE']),
  details: text.optional(),
})
export const review = z.object({
  决策质量: text,
  预测准确度: text,
  执行质量: text,
  实际结果: text,
  环境变化: text,
  可迁移教训: text,
})
const limits = z.object({
  L1: z.number().positive(),
  L2: z.number().positive(),
  L3: z.number().positive(),
})
const cap = z.number().int().min(0).max(1)
const row = (total: number, quorum: number, pass: number, override: number) =>
  z.object({
    total: z.literal(total),
    quorum: z.literal(quorum),
    pass: z.literal(pass),
    override: z.literal(override),
  })
export const charter = z.object({
  tiers: z.object({ L1: row(3, 2, 2, 2), L2: row(5, 3, 3, 4), L3: row(7, 4, 4, 5) }),
  allowL1Override: z.boolean(),
  blocking: z.tuple([z.literal('BLOCK'), z.literal('HOLD')]),
  maxBlackboxRounds: cap,
  maxSecondInquiryRounds: cap,
  maxResearchSupplements: cap,
  maxVetoRemands: cap,
  budgetPolicy: budgetPolicy.default('soft_warn'),
  tokenBudgetByTier: limits,
  wallTimeBudgetSecByTier: limits,
})
export type Charter = z.infer<typeof charter>
export const config = z.object({
  dataDir: text,
  timeoutMs: z.number().int().positive(),
  cooldownMs: z.number().positive(),
  models: z.record(
    text,
    z.object({
      model: text,
      provider: text.optional(),
      baseURL: z.url().optional(),
      keyEnv: text.optional(),
      usdPerMillion: z.number().nonnegative().optional(),
    }),
  ),
  chains: z.record(text, z.array(text).min(1)),
})
export type Config = z.infer<typeof config>
export type Stage =
  | 'SUBMIT_SPLIT'
  | 'CLARIFY_LOOP'
  | 'INTAKE_STANDARDIZE'
  | 'RESEARCH_EVIDENCE'
  | 'BLIND_ANCHOR'
  | 'BLACKBOX_DISCUSS'
  | 'PROPOSE_AND_SYNTHESIZE'
  | 'VOTE_AND_FINALIZE'
  | 'AWAITING_CHAIRPERSON'
  | 'CLOSED'
export type Status =
  | 'RUNNING'
  | 'PAUSED_BY_HUMAN'
  | 'CLARIFYING'
  | 'AWAITING_CONFIRM'
  | 'ENTRY'
  | 'FINAL'
  | 'ACTION'
  | 'CLOSED'
  | 'CANCELLED'
export type GateKind = 'PROPOSAL' | 'ANON_SPEECH' | 'INTERVENTION' | 'VETO_REASON'
export type Standard = z.infer<typeof standard> & {
  category?: 'FACT' | 'OPINION'
  speech?: z.infer<typeof speech>
  defects?: string[]
}
export type Gate = {
  kind: GateKind
  rawText: string
  result: Standard | z.infer<typeof proposal>
  back: Status
}
export type Flag = z.infer<typeof flag>
export type Resolution =
  | {
      result: 'DEFERRED'
      blockers: string[]
      leanSuggestion?: string
      missingQuestions?: string[]
    }
  | {
      result: 'ADOPTED'
      draft: Draft
      accepted: string[]
      reservations: string[]
      mark?: 'VETO_OVERRIDDEN'
    }
export type Artifact = { kind: string; payload: unknown; alias?: string; model?: string }
export type Session = {
  roster?: import('./preferences.js').Preferences['members']
  identity?: import('./methodology.js').Identity
  categoryId?: string
  tags?: string[]
  executionStatus?: string
  executionNotes?: string
  predecessorContext?: Record<string, unknown>[]
  scheduledAiCount?: number

  magi?: (import('./preferences.js').Advice & { id: string })[]
  magiAttempts?: number
  autoMagi?: boolean

  title?: string
  useMock?: boolean
  requestedTier?: Tier
  proposalType?: z.infer<typeof kind>
  researchMode?: ResearchMode
  fastTrack?: boolean
  skipClarify?: boolean
  clarifyRound?: number
  clarifyDone?: boolean
  clarify?: { round: number; summary: string; questions: ClarifyQuestion[] }
  clarifyAnswers?: ClarifyAnswer[]
  skippedStages?: Stage[]
  completedStages?: Stage[]
  budgetWarning?: 'HIGH' | 'EXCEEDED'
  budgetPaused?: boolean
  budgetOverride?: boolean
  minorityVerified?: boolean
  id: string
  version: number
  stage: Stage
  status: Status
  runMode: z.infer<typeof mode>
  tier: Tier
  active: Seat[]
  pause?: 'soft' | 'hard'
  remand: number
  inquiry: number
  supplements: number
  tokens: number
  cost: number
  elapsed: number
  facts: string
  values: string
  proposal?: z.infer<typeof proposal>
  gate?: Gate
  evidence: z.infer<typeof evidence>[]
  brief: string
  anchors: Record<string, z.infer<typeof anchor>>
  messages: Record<string, z.infer<typeof speech>>[]
  notes: string[]
  plans: Record<string, z.infer<typeof plan>>
  flags: (Flag & { source?: 'MAGI' })[]
  draft?: Draft
  ballots: Partial<Record<Seat, Ballot>>
  chair?: Ballot
  step: 'start' | 'discuss' | 'supplement' | 'plans' | 'draft' | 'review' | 'vote' | 'motion'
  defects?: string[]
  repairs?: string[]
  questions: string[]
  committeeResolution?: Resolution
  chairpersonFinalAction?: z.infer<typeof action>
  review?: z.infer<typeof review>
  parent?: string
  returnStatus?: Status
  rounds: number
}
