import { service } from './llm-bridge.js'
import { z } from 'zod'
const event = z.object({
  type: z.string(),
  time: z.number().optional(),
  data: z.object({
    source: z.object({ kind: z.string() }).optional(),
    content: z.unknown().optional(),
    message: z.object({ content: z.unknown() }).optional(),
  }),
})
type Query = {
  listSessions(): Promise<{ header: { id: string; createdAt: number } }[]>
  readTitle(id: string): Promise<unknown>
  readSurface(id: string): Promise<{ events: unknown[] }>
}
function text(c: unknown) {
  if (typeof c === 'string') return c.trim()
  if (!Array.isArray(c)) return ''
  return c
    .filter((v) => v?.type === 'text' && typeof v.text === 'string')
    .map((v) => v.text)
    .join('\n')
    .trim()
}
export function visible(events: unknown[]) {
  return events.flatMap((raw) => {
    const x = event.safeParse(raw).data
    if (!x) return []
    const human = x.type === 'user/message' && (!x.data.source || x.data.source.kind === 'user')
    const value = human
      ? text(x.data.content)
      : x.type === 'assistant/message'
        ? text(x.data.message?.content)
        : ''
    return value ? [{ time: x.time, text: (human ? '用户' : '助手') + '：' + value }] : []
  })
}
export function exported(raw: string) {
  const data = JSON.parse(raw)
  const a = Array.isArray(data) ? data : (data?.messages ?? data?.events)
  if (!Array.isArray(a)) throw Error('会话格式不支持')
  const result = visible(a)
  return (
    result.length
      ? result.map((x) => x.text)
      : a
          .filter((m) => ['user', 'assistant'].includes(m?.role) && text(m.content))
          .map((m) => m.role + '：' + text(m.content))
  ).join('\n')
}
export function conversations(ctx: unknown) {
  const query = () => service<Query>(ctx, 'sessionQuery')
  return {
    async list() {
      const q = query()
      if (!q) return []
      const rows = await q.listSessions(),
        out = []
      for (const { header: h } of rows) {
        try {
          const messages = visible((await q.readSurface(h.id)).events)
          if (!messages.length) continue
          const v = await q.readTitle(h.id).catch(() => null)
          const title =
            typeof v === 'string' ? v : z.object({ title: z.string() }).safeParse(v).data?.title
          out.push({
            id: h.id,
            title: title || messages[0].text.slice(0, 50),
            count: messages.length,
            updated: messages.at(-1)?.time ?? h.createdAt,
          })
        } catch {
          continue
        }
      }
      return out.sort((a, b) => b.updated - a.updated)
    },
    async read(id: string) {
      const q = query()
      if (!q || !(await q.listSessions()).some((r) => r.header.id === id)) throw Error('未找到对话')
      return visible((await q.readSurface(id)).events)
        .map((v) => v.text)
        .join('\n')
    },
  }
}
