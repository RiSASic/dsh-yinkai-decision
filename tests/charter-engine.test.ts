import { expect, it } from 'vitest'
import { draft, vote, rules } from './fixture.js'
import { tally, override, select, budget, validDraft } from '../src/core/charter-engine.js'
import type { Session, Tier } from '../src/core/types.js'
function session(tier: Tier = 'L2') {
  const active = select(tier, ['systemic', 'strategic'])
  return {
    tier,
    active,
    draft,
    ballots: Object.fromEntries(active.map((k) => [k, vote])),
    flags: [],
    tokens: 0,
    elapsed: 0,
  } as Pick<Session, 'tier' | 'active' | 'draft' | 'ballots' | 'chair' | 'flags' | 'elapsed' | 'tokens'>
}
it.each([
  ['L1', 2],
  ['L2', 4],
  ['L3', 5],
] as const)('固定门槛 %s', (tier, n) => {
  expect(override(rules, tier, n - 1)).toBe(false)
  expect(override(rules, tier, n)).toBe(true)
  const s = session(tier)
  expect(tally(rules, s).passed).toBe(true)
  delete s.ballots.rules_bottomline
  expect(tally(rules, s).passed).toBe(false)
  s.tokens = rules.tokenBudgetByTier[tier]
  expect(budget(rules, s)).toBe(1)
  s.tokens = 0
  s.elapsed = rules.wallTimeBudgetSecByTier[tier] * 1000
  expect(budget(rules, s)).toBe(1)
})
it('缺席与弃权不降低门槛', () => {
  const s = session()
  delete s.ballots.systemic
  s.ballots.strategic = { choice: 'ABSTAIN', ids: [], reservation: '' }
  expect(tally(rules, s).passed).toBe(false)
  s.chair = vote
  expect(tally(rules, s).passed).toBe(true)
  delete s.ballots.strategic
  expect(tally(rules, s).passed).toBe(false)
  expect(override({ ...rules, allowL1Override: false }, 'L1', 2)).toBe(false)
})
it.each(['BLOCK', 'HOLD', 'WARN', 'INFO'] as const)('红旗 %s', (level) => {
  const s = session()
  s.flags = [{ level, reason: '风险' }]
  expect(tally(rules, s).passed).toBe(['WARN', 'INFO'].includes(level))
})
it('互斥决选转移次选票', () => {
  const s = session()
  s.draft = {
    ...draft,
    type: 'MUTUALLY_EXCLUSIVE',
    items: ['a', 'b', 'c'].map((id) => ({ id, content: id, dependsOn: [] })),
  }
  s.ballots.systemic = s.ballots.strategic = { ...vote, ids: ['b'] }
  s.chair = { ...vote, ids: ['c', 'a'] }
  expect(tally(rules, s).rounds).toEqual([
    { a: 2, b: 2, c: 1 },
    { a: 3, b: 2 },
  ])
  expect(tally(rules, s).accepted).toEqual(['a'])
})
it('并行与条件依赖', () => {
  const s = session()
  s.draft = {
    ...draft,
    type: 'PARALLEL',
    items: [{ id: 'b', content: 'b', dependsOn: [] }, ...draft.items],
  }
  expect(tally(rules, s).accepted).toEqual(['a'])
  s.draft.type = 'CONDITIONAL'
  s.draft.items[1] = { ...draft.items[0], dependsOn: ['b'] }
  expect(tally(rules, s).passed).toBe(false)
  s.draft.items.reverse()
  expect(validDraft(s.draft)).toBe(false)
})
