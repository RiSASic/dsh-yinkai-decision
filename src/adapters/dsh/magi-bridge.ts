import { AsyncLocalStorage } from 'node:async_hooks'
import { z } from 'zod'
import type { Advisory, Preferences, DecisionContext } from '../../core/preferences.js'
import { interruptible } from '../../core/router.js'
import { service } from './llm-bridge.js'

// An Agent belongs to the active tool call, never to persisted council state.
export const currentAgent = new AsyncLocalStorage<object | undefined>()
interface Magi {
  apiVersion: 1
  version: string
  stub: boolean
  decide(
    input: {
      question: string
      reference: string
      context?: DecisionContext
      criticality: 'normal' | 'critical'
    },
    options: { signal: AbortSignal; parent?: object },
  ): Promise<unknown>
}
const unit = z.enum(['MELCHIOR-1', 'BALTHASAR-2', 'CASPER-3'])
const id = z.string().trim().min(1).max(160)
const score = z.number().min(0).max(1)
const brief = z.string().trim().min(1).max(1000)
const points = z.array(brief).max(16)
const ids = z.partialRecord(unit, id)
const card = z
  .object({
    schemaVersion: z.literal('1.0'),
    decisionId: id,
    reference: id.optional(),
    verdict: z.enum(['APPROVE', 'REJECT', 'VETO', 'INCOMPLETE']),
    status: z.enum(['completed', 'partial', 'degraded']),
    mode: z.enum(['fast', 'peer-review']),
    confidence: score,
    consensus: points,
    disagreements: points,
    blindSpots: points,
    votes: z
      .array(
        z.object({
          unit,
          stance: z.enum(['approve', 'reject', 'unavailable']),
          reason: brief,
          confidence: score,
        }),
      )
      .length(3),
    rankings: z
      .array(z.object({ unit, score, rank: z.number().int().min(1).max(3), critiques: points }))
      .max(3),
    childSessionIds: z.object({ independent: ids, peerReview: ids }),
    parentSessionId: id.optional(),
    tokens: z.number().int().nonnegative().optional(),
  })
  .refine((v) => {
    const children = Object.values(v.childSessionIds).flatMap((m) => Object.values(m))
    return (
      new Set(children).size === children.length &&
      new Set(v.votes.map((x) => x.unit)).size === 3 &&
      (v.rankings.length === 0 ||
        (v.mode === 'peer-review' &&
          new Set(v.rankings.map((x) => x.unit)).size === 3 &&
          v.rankings.every((x, i) => x.rank === i + 1))) &&
      (v.status !== 'completed' ||
        (children.length === (v.mode === 'fast' ? 3 : 6) &&
          v.rankings.length === (v.mode === 'fast' ? 0 : 3)))
    )
  })
export function magiBridge(ctx: unknown, policy: () => Preferences['magiIntegration']): Advisory {
  function find() {
    const api = service<Magi>(ctx, 'magi')
    return api?.apiVersion === 1 && typeof api.decide === 'function' ? api : undefined
  }
  return {
    detect() {
      try {
        const api = find()
        return api ? { available: true, version: api.version, stub: api.stub } : { available: false }
      } catch {
        return { available: false }
      }
    },
    async vote(question, reference, signal, context, mock = false) {
      if (!policy().enabled) return
      const api = find()
      if (!api || (mock && !api.stub)) return
      const timed = AbortSignal.any([signal, AbortSignal.timeout(210000)])
      timed.throwIfAborted()
      const result = card.parse(
        await interruptible(
          api.decide(
            {
              question,
              reference,
              context,
              criticality: /资金|隐私|安全|删除|不可逆|支付/.test(question) ? 'critical' : 'normal',
            },
            { signal: timed, parent: currentAgent.getStore() },
          ),
          timed,
        ),
      )
      timed.throwIfAborted()
      if (
        result.reference !== reference ||
        result.status === 'partial' ||
        result.verdict === 'INCOMPLETE' ||
        result.votes.some((v) => v.stance === 'unavailable')
      )
        return
      const { votes, decisionId, ...rest } = result
      return { ...rest, question, opinions: votes, key: decisionId }
    },
  }
}
