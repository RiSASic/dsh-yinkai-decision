import { z } from 'zod'
import type { Config } from './types.js'
import { seats, type Seat } from './methodology.js'
import { policy } from './context-projector.js'
export type Request = {
  model: Config['models'][string]
  role: string
  task: string
  system: string
  user: string
  signal: AbortSignal
  repair: boolean
}
export type Transport = (
  r: Request,
) => Promise<{ text: string; tokens?: number; cost?: number; model?: string }>
export type Charge = { model: string; tokens: number; cost: number; task: string; code: string }
export function interruptible<T>(work: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((ok, fail) => {
    const abort = () => fail(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    work.then(ok, fail).finally(() => signal.removeEventListener('abort', abort))
    if (signal.aborted) abort()
  })
}
export class Router {
  settings?: import('./preferences.js').Preferences
  private cooldown = new Map<string, { until: number; count: number }>()
  constructor(
    readonly config: Config,
    private transport: Transport,
    private now = Date.now,
  ) {
    for (const role of ['moderator', 'researcher', ...seats])
      if (!config.chains[role]?.length) throw Error('未配置模型链 ' + role)
    for (const chain of Object.values(config.chains))
      for (const id of chain) if (!config.models[id]) throw Error('未知模型 ' + id)
  }
  async call<T>(
    role: string,
    task: string,
    prompt: string,
    user: string,
    schema: z.ZodType<T>,
    signal: AbortSignal,
    bill: (c: Charge) => void,
  ) {
    let actual = '',
      code = 'UNAVAILABLE'
    const prefs = this.settings?.members[role as Seat]
    const system =
      policy +
      '\n' +
      prompt +
      (prefs?.note && task !== 'discuss' ? '\n个人偏好（不得改变议事规程）：' + prefs.note : '') +
      '\n' +
      JSON.stringify(z.toJSONSchema(schema, { io: 'input' }))
    const chain = (
      this.config.chains[role] ?? (role.startsWith('custom_') ? this.config.chains.moderator : [])
    ).map((id) => this.config.models[id])
    for (const model of chain) {
      const id = JSON.stringify([model.provider, model.baseURL, model.model])
      const cool = this.cooldown.get(id)
      actual = model.model
      if (cool && cool.until > this.now()) {
        code = 'COOLDOWN'
        continue
      }
      let error = ''
      for (let n = 0; n <= (prefs?.retries ?? 1); n++) {
        signal.throwIfAborted()
        const timed = AbortSignal.any([
          signal,
          AbortSignal.timeout(prefs?.timeoutMs ?? this.config.timeoutMs),
        ])
        const req = { role, task, model, system, user: user + error, signal: timed, repair: n > 0 }
        try {
          const res = await interruptible(this.transport(req), timed)
          actual = res.model ?? model.model
          const tokens = res.tokens ?? Math.ceil((system.length + req.user.length + res.text.length) / 2)
          const cost = res.cost ?? (tokens * (model.usdPerMillion ?? 0)) / 1e6
          let value: T
          try {
            value = schema.parse(JSON.parse(res.text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, '')))
          } catch (e) {
            code = 'INVALID_JSON'
            bill({ model: actual, tokens, cost, task, code })
            if (n === (prefs?.retries ?? 1)) return { status: 'ABSENT' as const, model: actual, code }
            error =
              '\n请重新生成完整 JSON，修复这些校验错误：' +
              (e instanceof z.ZodError ? JSON.stringify(e.issues) : String(e)).slice(0, 1500)
            continue
          }
          this.cooldown.delete(id)
          bill({ model: actual, tokens, cost, task, code: 'OK' })
          return { status: 'OK' as const, value, model: actual }
        } catch (e) {
          if (signal.aborted) throw signal.reason
          const status = (e as { status?: number })?.status
          code = timed.aborted ? 'TIMEOUT' : String(status ?? 'TRANSPORT')
          bill({ model: actual, tokens: 0, cost: 0, task, code })
          const count = (cool?.count ?? 0) + 1
          this.cooldown.set(id, {
            count,
            until: this.now() + this.config.cooldownMs * 2 ** Math.min(count - 1, 6),
          })
          break
        }
      }
    }
    return { status: 'ABSENT' as const, model: actual, code }
  }
}
