import { it, expect, vi } from 'vitest'
import { catalog, bridge } from '../src/adapters/dsh/llm-bridge.js'
import { Router } from '../src/core/router.js'
import { cfg } from './fixture.js'
import { z } from 'zod'
it('严格 Cordis 服务读取、异步目录、默认路由与用量', async () => {
  const stream = vi.fn(async function* () {
    yield { type: 'text-delta', text: '{"ok":true}' }
    yield { type: 'usage', usage: { inputTokens: 51, outputTokens: 15, costUsd: 0.02 } }
  })
  const ctx = {
    get: (k: string) =>
      k === 'llm'
        ? {
            listProviders: async () => [{ id: 'provider' }],
            listModels: async () => [{ id: 'A' }],
            stream,
          }
        : { currentSelection: () => ({ provider: 'provider', model: 'A' }) },
  }
  expect((await catalog(ctx)).providers[0].models).toEqual(['A'])
  const c = structuredClone(cfg)
  c.models.fast = { model: '@default' }
  const bill = vi.fn()
  const res = await new Router(c, bridge(ctx as never, {}, true)).call(
    'moderator',
    'task',
    'sys',
    'data',
    z.object({ ok: z.boolean() }),
    new AbortController().signal,
    bill,
  )
  expect(res.model).toBe('provider/A')
  expect(bill).toHaveBeenCalledWith(expect.objectContaining({ tokens: 66, cost: 0.02 }))
  expect(stream).toHaveBeenCalledWith(expect.objectContaining({ provider: 'provider', model: 'A' }))
})
it('宿主缺失时不自动外发，单厂商目录失败不阻断其他目录', async () => {
  expect(
    (
      await catalog({
        llm: {
          listProviders: () => [{ id: 'a' }, { id: 'b' }],
          listModels: (id: string) => {
            if (id === 'a') throw Error()
            return [{ id: 'B' }]
          },
        },
      })
    ).providers[1].models,
  ).toEqual(['B'])
  const fn = bridge({} as never, {}, true)
  await expect(
    fn({
      model: { model: 'A', baseURL: 'http://localhost' },
      signal: new AbortController().signal,
      user: '',
      task: '',
      role: '',
      system: '',
      repair: false,
    }),
  ).rejects.toThrow('DSH')
})
