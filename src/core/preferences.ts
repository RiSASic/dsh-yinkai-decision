import { z } from 'zod'
import { seat, mode, tier, text, budgetPolicy, type Charter } from './types.js'
import { seats, methodology, modern } from './methodology.js'
export const roles = ['moderator', 'researcher', 'reverse', ...seats]
const route = z.object({ provider: text.max(200), model: text.max(240) })
export const member = z.object({
  name: text.max(60),
  label: text.max(120),
  description: text.max(3000),
  deliverable: text.max(1200),
  checklist: z.string().max(1600),
  enabled: z.boolean(),
  required: z.boolean(),
  review: z.boolean(),
  propose: z.boolean(),
  timeoutMs: z.number().int().min(1000).max(300000),
  retries: z.number().int().min(0).max(2),
  note: z.string().max(1200),
})
const budget = z.record(tier, z.number().int().positive().max(100000000))
export const preferences = z
  .object({
    identity: z
      .object({
        userName: z.string().trim().max(60).default(''),
        userTitle: z.string().trim().max(60).default(''),
        moderatorTitle: text.max(60),
        researcherTitle: text.max(60),
        memberRoleTitle: text.max(60),
        groupTitle: text.max(60),
      })
      .default(modern),
    document: z
      .object({
        signature: z.string().max(100),
        cost: z.boolean(),
        discussion: z.boolean(),
        review: z.boolean(),
        html: z.string().max(100000),
        md: z.string().max(100000),
      })
      .default({ signature: '', cost: true, discussion: true, review: true, html: '', md: '' }),
    enabled: z.boolean(),
    mock: z.boolean(),
    tier: z.union([tier, z.literal('AUTO')]),
    mode,
    bindings: z.record(
      z
        .string()
        .regex(
          /^(moderator|researcher|reverse|dialectical|rules_bottomline|strategic|systemic|historical|innovative|custom_[a-z0-9_-]{1,60})$/,
        ),
      z.object({
        primary: route.nullable(),
        fallback: route.nullable(),
        usdPerMillion: z.number().nonnegative().nullable(),
      }),
    ),
    members: z.record(seat, member),
    preferred: z
      .array(seat)
      .length(2)
      .refine(
        (v) =>
          new Set(v).size === 2 && v.every((k) => seats.slice(2).includes(k) || k.startsWith('custom_')),
      ),
    magiIntegration: z.object({
      enabled: z.boolean(),
      autoTriggerOnBinaryDispute: z.boolean(),
      risk: z.boolean(),
      binary: z.boolean(),
      limit: z.number().int().min(1).max(10),
    }),
    budgetPolicy: budgetPolicy.default('soft_warn'),
    tokens: budget,
    seconds: z.record(tier, z.number().int().min(1).max(86400)),
    heading: text.max(80),
    prefix: text.regex(/^[a-zA-Z0-9_-]{1,24}$/),
  })
  .refine((p) => {
    const a = Object.values(p.members).filter((m) => m.enabled)
    return (
      p.preferred.every((k) => p.members[k]) &&
      a.length >= 2 &&
      Object.keys(p.members).length <= 98 &&
      a.some((m) => m.review) &&
      a.some((m) => m.propose) &&
      roles.every((k) => p.bindings[k]) &&
      seats.every((k) => p.members[k]) &&
      Object.keys(p.members).every((k) => p.bindings[k])
    )
  }, '至少两位启用，至少一位可复核、一位可提案')
export type Preferences = z.infer<typeof preferences>
export function defaults(r: Charter): Preferences {
  return preferences.parse({
    enabled: true,
    mock: true,
    tier: 'AUTO',
    mode: 'AUTO_INTERRUPTIBLE',
    preferred: ['strategic', 'systemic'],
    bindings: Object.fromEntries(
      roles.map((k) => [k, { primary: null, fallback: null, usdPerMillion: null }]),
    ),
    members: Object.fromEntries(
      seats.map((k) => [
        k,
        {
          timeoutMs: 45000,
          retries: 1,
          name: methodology[k][0],
          label: methodology[k][1],
          description: methodology[k][2],
          deliverable: methodology[k][3],
          checklist: methodology[k][3],
          enabled: true,
          required: seats.indexOf(k) < 2,
          review: k === 'rules_bottomline',
          propose: true,
          note: '',
        },
      ]),
    ),
    magiIntegration: {
      enabled: true,
      autoTriggerOnBinaryDispute: true,
      risk: true,
      binary: true,
      limit: 2,
    },
    budgetPolicy: r.budgetPolicy ?? 'soft_warn',
    tokens: r.tokenBudgetByTier,
    seconds: r.wallTimeBudgetSecByTier,
    heading: 'Yinkai决策',
    prefix: 'YKJC',
  })
}
export type DecisionContext = { goal?: string; constraints?: string[]; options?: string[] }
export type Advice = {
  confidence?: number
  mode?: 'fast' | 'peer-review'
  status?: string
  consensus?: string[]
  disagreements?: string[]
  blindSpots?: string[]
  rankings?: { unit: string; score: number; rank: number; critiques: string[] }[]
  childSessionIds?: { independent: Record<string, string>; peerReview: Record<string, string> }
  parentSessionId?: string
  question: string
  verdict: string
  opinions: { unit: string; stance: string; reason: string }[]
  key?: string
  tokens?: number
}
export interface Advisory {
  detect(): { available: boolean; version?: string; stub?: boolean }
  vote(
    question: string,
    reference: string,
    signal: AbortSignal,
    context?: DecisionContext,
    mock?: boolean,
  ): Promise<Advice | undefined>
}
