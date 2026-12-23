import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-llm'
import { z } from 'zod'
import type { Transport } from '../../core/router.js'
const response = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.object({ total_tokens: z.number().nonnegative() }).optional(),
  model: z.string().optional(),
})

export function service<T>(ctx: unknown, key: string): T | undefined {
  const c = ctx as { get?: (name: string) => unknown } & Record<string, unknown>
  try {
    const v = c.get?.(key)
    if (v != null) return v as T
  } catch {}
  try {
    return c[key] as T
  } catch {
    return undefined
  }
}
export function defaultRoute(ctx: unknown) {
  try {
    const v = service<{ currentSelection(): { provider: string; model: string } }>(
      ctx,
      'agentDefaultModel',
    )?.currentSelection()
    if (v?.provider && v.model) return { provider: v.provider, model: v.model }
  } catch {}
  return null
}
export async function catalog(ctx: unknown) {
  const llm = service<Context['llm']>(ctx, 'llm')
  const providers = llm
    ? await Promise.resolve()
        .then(() => llm.listProviders())
        .catch(() => [])
    : []
  return {
    current: defaultRoute(ctx),
    providers: await Promise.all(
      providers.map(async (p) => {
        try {
          return { id: p.id, name: p.name, models: (await llm!.listModels(p.id)).map((m) => m.id) }
        } catch {
          return { id: p.id, name: p.name, models: [] }
        }
      }),
    ),
  }
}
export function bridge(ctx: Context, env: NodeJS.ProcessEnv = process.env, hostOnly = false): Transport {
  return async ({ model: m, user, system, signal, repair }) => {
    const llm = service<Context['llm']>(ctx, 'llm')
    if (llm) {
      const selected = m.model === '@default' ? defaultRoute(ctx) : m
      if (!selected) throw Error('请设置 DSH 默认模型')
      const providers = selected.provider ? [{ id: selected.provider }] : await llm.listProviders()
      for (const { id } of providers) {
        if (!selected.provider && !(await llm.isModelInCatalog(id, selected.model).catch(() => false)))
          continue
        let text = '',
          tokens: number | undefined,
          cost: number | undefined
        for await (const part of llm.stream({
          provider: id,
          model: selected.model,
          system,
          messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
          signal,
          ...(repair ? { temperature: 0 } : {}),
        })) {
          if (part.type === 'text-delta') text += part.text
          if (part.type === 'usage') {
            tokens = part.usage.totalTokens ?? part.usage.inputTokens + part.usage.outputTokens
            const usd = (part.usage as { costUsd?: number }).costUsd
            if (typeof usd === 'number' && Number.isFinite(usd) && usd >= 0) cost = usd
          }
          if (part.type === 'finish' && (part.reason as { kind?: string })?.kind === 'error')
            throw Error('宿主模型调用失败')
        }
        return { text, tokens, cost, model: id + '/' + selected.model }
      }
    }
    if (hostOnly) throw Error('DSH 未提供可用模型')
    if (!m.baseURL) throw Error('模型未注册')
    const key = m.keyEnv && env[m.keyEnv]
    if (m.keyEnv && !key) throw Error('未配置模型密钥')
    const res = await fetch(m.baseURL.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      signal,
      body: JSON.stringify({
        model: m.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: repair ? 0 : 0.3,
        response_format: { type: 'json_object' },
      }),
    })
    if (!res.ok) throw Object.assign(Error('模型服务失败'), { status: res.status })
    const obj = response.parse(await res.json())
    return { text: obj.choices[0].message.content, tokens: obj.usage?.total_tokens, model: obj.model }
  }
}
