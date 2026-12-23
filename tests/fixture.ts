import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { afterEach } from 'vitest'
import * as t from '../src/core/types.js'
import { SQLiteStore } from '../src/core/storage/sqlite-store.js'
import { Router, type Request } from '../src/core/router.js'
import { Orchestrator } from '../src/core/orchestrator.js'
export const rules = t.charter.parse(parse(readFileSync('charter.default.yaml', 'utf8')))
export const cfg = t.config.parse(parse(readFileSync('config.default.yaml', 'utf8')))
export const input = {
  objectiveFacts: '购买设备',
  valueConstraints: '预算500',
  chairpersonSeal: '秘密123',
}
export const vote: t.Ballot = { choice: 'APPROVE', ids: ['a'], reservation: '注意寿命' }
export const draft: t.Draft = {
  type: 'SINGLE',
  body: '先试用',
  items: [{ id: 'a', content: '试用', dependsOn: [] }],
  prerequisites: '样机',
  acceptance: '低于500',
  stopLoss: '超支停止',
  diff: [{ change: '先试后买', from: ['M-01'] }],
  conflicts: [],
}
const engines: Orchestrator[] = []
afterEach(async () => {
  for (const e of engines.splice(0)) {
    await e.close()
    rmSync(e.store.dir, { recursive: true, force: true })
  }
})
export function fixture(tier: t.Tier = 'L1', hook?: (r: Request) => unknown) {
  const calls: Request[] = []
  const router = new Router(cfg, async (r) => {
    calls.push(r)
    const aliases = [...new Set(r.user.match(/M-0[1-7]/g) ?? [])]
    const self = r.user.match(/&quot;self&quot;:&quot;(M-0\d)/)?.[1]
    const speech = {
      reply: '@' + aliases.find((a) => a !== self) + ' 是否有样机',
      claim: '先试用',
      reason: '控制风险',
    }
    const std = { standardizedText: '购买方案', diffNotes: '明确预算' }
    const values: Record<string, unknown> = {
      CLARIFY: { needClarify: false, summary: '信息已充分', questions: [] },
      PROPOSAL: {
        ...std,
        tier,
        nominees: ['systemic', 'historical'],
        goal: '选购',
        constraints: '预算',
        type: 'SINGLE',
        candidates: ['a'],
        research: ['参数'],
      },
      INTERVENTION: { ...std, category: 'FACT' },
      ANON_SPEECH: { ...std, speech },
      VETO_REASON: { ...std, defects: ['未验证'] },
      research: { brief: '无外部验证', evidence: [] },
      anchor: { angle: '成本', keyDoubt: '参数', openQuestion: '预算够吗' },
      discuss: speech,
      plans: { method: '试用', amendments: [], citations: ['E-01'], flags: [] },
      draft: { ...draft, diff: [{ change: '先试用', from: [aliases[0]] }] },
      review: { flags: [] },
      vote,
      motion: { choice: 'REPAIR', reason: '增加验证' },
    }
    return { text: JSON.stringify((await hook?.(r)) ?? values[r.task]), tokens: 15 }
  })
  const store = new SQLiteStore(mkdtempSync(join(tmpdir(), 'yinkai-')))
  const e = new Orchestrator(store, router, structuredClone(rules))
  engines.push(e)
  async function entry() {
    const { id } = await e.create(input)
    await e.confirm(id, 'approve')
    return id
  }
  return { e, store, calls, entry }
}
