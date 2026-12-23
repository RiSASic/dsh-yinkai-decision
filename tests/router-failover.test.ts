import { once } from 'node:events'
import { it, expect } from 'vitest'
import { cfg } from './fixture.js'
import { Router, type Charge } from '../src/core/router.js'
import { standard } from '../src/core/types.js'
const good = { text: JSON.stringify({ standardizedText: '确认', diffNotes: '修正' }), tokens: 10 }
function call(r: Router, ledger: Charge[] = []) {
  return r.call('moderator', 'test', '指令', '数据', standard, new AbortController().signal, (c) =>
    ledger.push(c),
  )
}
it('429 切换、冷却、恢复', async () => {
  let now = 0,
    attempt = 0
  const r = new Router(
    cfg,
    async (req) => {
      if (req.model === cfg.models.fast && ++attempt === 1) throw { status: 429 }
      return good
    },
    () => now,
  )
  expect((await call(r)).model).toBe(cfg.models.alternate.model)
  await call(r)
  expect(attempt).toBe(1)
  now += cfg.cooldownMs
  expect((await call(r)).model).toBe(cfg.models.fast.model)
})
it('Zod 修复并计费', async () => {
  const ledger: Charge[] = []
  const r = new Router(cfg, async (req) =>
    req.user.includes('diffNotes') && req.repair ? good : { text: '{}', tokens: 4 },
  )
  expect((await call(r, ledger)).status).toBe('OK')
  expect(ledger.map((c) => c.tokens)).toEqual([4, 10])
})
it('修复失败标为 ABSENT', async () => {
  let n = 0
  const result = await call(
    new Router(cfg, async () => {
      n++
      return { text: 'invalid' }
    }),
  )
  expect(n).toBe(2)
  expect(result).toMatchObject({ status: 'ABSENT', code: 'INVALID_JSON', model: cfg.models.fast.model })
})
it('超时链即便传输层未响应取消也能结束', async () => {
  const r = new Router({ ...cfg, timeoutMs: 8 }, () => new Promise(() => {}))
  expect(await call(r)).toMatchObject({ status: 'ABSENT', code: 'TIMEOUT' })
})

it('本地 OpenAI 兼容 HTTP 和宿主目录优先', async () => {
  const { bridge } = await import('../src/adapters/dsh/llm-bridge.js')
  const { createServer } = await import('node:http')
  let hits = 0
  const server = createServer((req, res) => {
    hits++
    if (req.url !== '/v1/chat/completions') {
      res.writeHead(404)
      res.end()
      return
    }
    res.end(
      JSON.stringify({ choices: [{ message: { content: good.text } }], usage: { total_tokens: 32 } }),
    )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('本地端口无效')
    const config = structuredClone(cfg)
    config.models.fast = { model: 'local', baseURL: 'http://127.0.0.1:' + addr.port + '/v1' }
    const ledger: Charge[] = []
    const host = {
      llm: {
        listProviders: () => [{ id: 'mock-host' }],
        isModelInCatalog: async () => true,
        async *stream() {
          yield { type: 'text-delta', text: good.text }
        },
      },
    }
    expect((await call(new Router(config, bridge(host as never)))).model).toBe('mock-host/local')
    expect(hits).toBe(0)
    expect((await call(new Router(config, bridge({} as never)), ledger)).status).toBe('OK')
    expect(ledger[0].tokens).toBe(32)
    expect(hits).toBe(1)
  } finally {
    server.close()
  }
})
