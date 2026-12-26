import { it, expect, vi } from 'vitest'
import { fixture, input } from './fixture.js'
import { defaults } from '../src/core/preferences.js'
import { magiBridge } from '../src/adapters/dsh/magi-bridge.js'
const answer = {
  decisionId: 'magi-123',
  schemaVersion: '1.0',
  status: 'completed',
  mode: 'fast',
  confidence: 0.8,
  consensus: ['共同结论'],
  disagreements: ['成本分歧'],
  blindSpots: ['补充报价'],
  rankings: [],
  childSessionIds: {
    independent: { 'MELCHIOR-1': 'c1', 'BALTHASAR-2': 'c2', 'CASPER-3': 'c3' },
    peerReview: {},
  },
  verdict: 'APPROVE',
  votes: ['MELCHIOR-1', 'BALTHASAR-2', 'CASPER-3'].map((unit) => ({
    unit,
    stance: unit === 'CASPER-3' ? 'reject' : 'approve',
    confidence: 0.8,
    reason: '符合预设条件',
  })),
}
it('缺失或关闭联动不影响主流程', async () => {
  const { e, entry } = fixture()
  e.prefs = defaults(e.rules)
  const opt = e.prefs.magiIntegration,
    decide = vi.fn()
  opt.enabled = false
  e.advisory = magiBridge({ get: () => ({ version: '1.0.10', apiVersion: 1, decide }) }, () => opt)
  expect(await e.advisory.vote('能否试行？', 'id', new AbortController().signal)).toBeUndefined()
  expect(decide).not.toHaveBeenCalled()
  opt.enabled = true
  e.advisory = magiBridge({}, () => opt)
  const id = await entry()
  expect(e.canConsult(e.store.get(id))).toBe(false)
  await e.speak(id)
  expect(e.store.get(id).status).toBe('FINAL')
})
it('只发送问题、议案引用与公开决策框架，证据入库且执行次数受限', async () => {
  const { e, entry, calls } = fixture()
  e.prefs = defaults(e.rules)
  const opt = e.prefs.magiIntegration
  opt.enabled = true
  opt.limit = 1
  const decide = vi.fn(async ({ reference }: { reference: string }) => ({ ...answer, reference }))
  e.advisory = magiBridge(
    { get: (key: string) => (key === 'magi' ? { apiVersion: 1, version: '1.0.10', decide } : null) },
    () => opt,
  )
  const id = await entry()
  await e.consult(id, '是否满足最低标准？')
  expect(JSON.stringify(decide.mock.calls)).not.toContain(input.chairpersonSeal)
  const saved = e.store.get(id)
  expect(saved.flags).toContainEqual({ level: 'WARN', reason: '成本分歧', source: 'MAGI' })
  expect(saved.questions).toContain('补充报价')
  expect(saved.magi?.[0].childSessionIds?.independent['CASPER-3']).toBe('c3')
  expect(saved.evidence.at(-1)?.originalExcerpt).not.toContain('c3')
  expect(decide.mock.calls[0][0].reference).toBe(id)
  expect(e.store.get(id).evidence.at(-1)?.evidence_id).toBe('MAGI-01')
  await expect(e.consult(id, '再来一次')).rejects.toThrow()
  await e.speak(id)
  expect(calls.some((c) => c.task === 'vote' && c.user.includes('MAGI-01'))).toBe(true)
})
it('自动提请至多一次，不能解除 HOLD', async () => {
  const { e, entry } = fixture('L2', (r) =>
    r.task === 'review' ? { flags: [{ level: 'HOLD', reason: '费用未知' }] } : undefined,
  )
  e.prefs = defaults(e.rules)
  const opt = e.prefs.magiIntegration
  opt.enabled = opt.autoTriggerOnBinaryDispute = true
  const decide = vi.fn(async ({ reference }: { reference: string }) => ({ ...answer, reference }))
  e.advisory = magiBridge({ magi: { apiVersion: 1, decide } }, () => opt)
  const id = await entry()
  await e.speak(id)
  await e.speak(id)
  expect(decide).toHaveBeenCalledTimes(1)
  await e.decide(id, 'APPROVE')
  expect(e.store.get(id).committeeResolution?.result).toBe('DEFERRED')
})
it('动态装卸、错误版本、重复身份和无效溯源均不会被当成有效裁决', async () => {
  const { e } = fixture()
  const opt = defaults(e.rules).magiIntegration
  let api: unknown
  const bridge = magiBridge({ get: (key: string) => (key === 'magi' ? api : undefined) }, () => opt)
  expect(bridge.detect().available).toBe(false)
  api = { apiVersion: 2, decide: vi.fn() }
  expect(bridge.detect().available).toBe(false)
  for (const bad of [
    { confidence: 2 },
    { votes: Array(3).fill(answer.votes[0]) },
    { childSessionIds: { independent: {}, peerReview: {} } },
  ]) {
    api = { apiVersion: 1, decide: async () => ({ ...answer, reference: 'r', ...bad }) }
    expect(bridge.detect().available).toBe(true)
    await expect(bridge.vote('是否继续', 'r', new AbortController().signal)).rejects.toThrow()
  }
  api = undefined
  expect(await bridge.vote('是否继续', 'r', new AbortController().signal)).toBeUndefined()
})
