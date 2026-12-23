import { z } from 'zod'
import type { Advisory, Preferences } from '../../core/preferences.js'
import { interruptible } from '../../core/router.js'
import { service } from './llm-bridge.js'

interface Core {
  version: string
  apiVersion: number
  runVote(
    req: { question: string; protocol: string; criticality: string },
    opts: { sessionId: string; signal: AbortSignal },
  ): Promise<unknown>
  bridgeEnvironment?(): { store?: { config(): { llmMode?: string } } }
}
const result = z.object({
  key: z.string().optional(),
  verdict: z.string(),
  opinions: z
    .array(
      z.object({
        unit: z.string(),
        stance: z.string().optional(),
        reason: z.string().optional(),
        error: z.unknown().optional(),
        tokens: z.unknown().optional(),
      }),
    )
    .length(3),
})
export function magiBridge(ctx: unknown, policy: () => Preferences['magiIntegration']): Advisory {
  function find() {
    const core = service<Core>(ctx, 'magiCore')
    return core?.apiVersion === 1 && typeof core.runVote === 'function' ? core : undefined
  }
  return {
    detect() {
      try {
        const core = find()
        if (!core) return { available: false }
        let stub = false
        try {
          stub = core.bridgeEnvironment?.().store?.config().llmMode === 'stub'
        } catch {}
        return { available: true, version: core.version, stub }
      } catch {
        return { available: false }
      }
    },
    async vote(question, sessionId, signal) {
      if (!policy().enabled) return
      const core = find()
      if (!core) return
      const timed = AbortSignal.any([signal, AbortSignal.timeout(90000)])
      const raw = await interruptible(
        core.runVote(
          {
            question,
            protocol: 'independent',
            criticality: /资金|隐私|安全|删除|不可逆|支付/.test(question) ? 'critical' : 'normal',
          },
          { sessionId, signal: timed },
        ),
        timed,
      )
      const value = result.parse(raw)
      const opinions = value.opinions.map((o) => ({
        unit: o.unit,
        stance: o.stance ?? '未完成',
        reason: o.reason ?? '单元未返回有效意见',
      }))
      if (
        !['MELCHIOR', 'BALTHASAR', 'CASPER'].every((name) =>
          opinions.some((o) => o.unit.startsWith(name)),
        )
      )
        throw Error('缺少裁断单元')
      const tokens = value.opinions.reduce(
        (sum, o) =>
          sum +
          (typeof o.tokens === 'number'
            ? o.tokens
            : Number((o.tokens as { totalTokens?: number })?.totalTokens) || 0),
        0,
      )
      return { question, verdict: value.verdict, opinions, key: value.key, tokens }
    },
  }
}
