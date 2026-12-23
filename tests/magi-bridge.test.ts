import { it, expect, vi } from 'vitest'
import { fixture, input } from './fixture.js'
import { defaults } from '../src/core/preferences.js'
import { magiBridge } from '../src/adapters/dsh/magi-bridge.js'
const answer = {
  key: 'magi-123',
  verdict: 'APPROVE',
  opinions: ['MELCHIOR-1', 'BALTHASAR-2', 'CASPER-3'].map((unit) => ({
    unit,
    stance: 'approve',
    reason: '符合预设条件',
  })),
}
it('缺失或关闭联动不影响主流程', async () => {
  const { e, entry } = fixture()
  e.prefs = defaults(e.rules)
  const opt = e.prefs.magiIntegration,
    runVote = vi.fn()
  e.advisory = magiBridge({ get: () => ({ version: '1.0.9', apiVersion: 1, runVote }) }, () => opt)
  expect(await e.advisory.vote('能否试行？', 'id', new AbortController().signal)).toBeUndefined()
  expect(runVote).not.toHaveBeenCalled()
  opt.enabled = true
  e.advisory = magiBridge({}, () => opt)
  const id = await entry()
  expect(e.canConsult(e.store.get(id))).toBe(false)
  await e.speak(id)
  expect(e.store.get(id).status).toBe('FINAL')
})
it('仅发送二元问题与会话 ID，证据入库且执行次数受限', async () => {
  const { e, entry, calls } = fixture()
  e.prefs = defaults(e.rules)
  const opt = e.prefs.magiIntegration
  opt.enabled = true
  opt.limit = 1
  const runVote = vi.fn(async () => answer)
  e.advisory = magiBridge(
    { get: (key: string) => (key === 'magiCore' ? { apiVersion: 1, version: '1.0.9', runVote } : null) },
    () => opt,
  )
  const id = await entry()
  await e.consult(id, '是否满足最低标准？')
  expect(JSON.stringify(runVote.mock.calls)).not.toContain(input.chairpersonSeal)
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
  const runVote = vi.fn(async () => answer)
  e.advisory = magiBridge({ magiCore: { apiVersion: 1, runVote } }, () => opt)
  const id = await entry()
  await e.speak(id)
  await e.speak(id)
  expect(runVote).toHaveBeenCalledTimes(1)
  await e.decide(id, 'APPROVE')
  expect(e.store.get(id).committeeResolution?.result).toBe('DEFERRED')
})
