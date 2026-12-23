import { it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runtime } from '../src/adapters/dsh/runtime.js'
import { serve } from '../src/adapters/http/server.js'
import { dossier } from '../src/core/dossier-exporter.js'
import { fixture, input } from './fixture.js'

const cleanup: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!()
})

function setupMock() {
  const dir = mkdtempSync(join(tmpdir(), 'yk-v22-'))
  const { engine: e, prefs } = runtime({} as never, { dataDir: dir, native: true }, 5)
  cleanup.push(async () => {
    await e.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { e, prefs, dir }
}

const mealInput = {
  title: '吃饭与否（下午4:40下课，6:30上课，来回宿舍各半小时）',
  objectiveFacts: '下午4:40下课，晚上6:30还有晚课，来回宿舍单程各半小时（往返合计1小时）。纠结要不要回宿舍吃饭。',
  valueConstraints: '不能迟到，晚课要保持精力不犯困，尽量少折腾',
  chairpersonSeal: '我直觉想先回宿舍吃顿正餐，但可能太赶。',
  tier: 'L1' as const,
  researchMode: 'off' as const,
  fastTrack: true,
  useMock: true,
}

it('L1 真实案例：主持人主动追问、关闭网络调研直通、产出人话版最终决策结论', async () => {
  const { e, prefs } = setupMock()
  const created = await e.create(mealInput)
  const s1 = e.store.get(created.id)
  expect(s1.status).toBe('CLARIFYING')
  expect(s1.stage).toBe('CLARIFY_LOOP')
  expect(s1.clarify?.questions.length).toBeGreaterThanOrEqual(2)
  expect(s1.clarify?.questions.every((q) => q.options.length >= 2)).toBe(true)

  // Answer clarifying questions
  await e.clarify(created.id, 'answer', [
    {
      id: 'q1',
      question: s1.clarify!.questions[0].question,
      answer: s1.clarify!.questions[0].options[0],
    },
    {
      id: 'q2',
      question: s1.clarify!.questions[1].question,
      answer: s1.clarify!.questions[1].options[0],
    },
    {
      id: 'q3',
      question: s1.clarify!.questions[2].question,
      answer: s1.clarify!.questions[2].options[0],
    },
  ])

  const s2 = e.store.get(created.id)
  expect(s2.status).toBe('AWAITING_CONFIRM')
  expect(s2.facts).toContain('补充澄清')
  expect(s2.gate?.kind).toBe('PROPOSAL')

  // Confirm proposal -> L1 fastTrack + research off -> jumps cleanly to FINAL!
  await e.confirm(created.id, 'approve')
  const s3 = e.store.get(created.id)
  expect(s3.status).toBe('FINAL')
  expect(s3.skippedStages).toContain('RESEARCH_EVIDENCE')
  expect(s3.skippedStages).toContain('BLACKBOX_DISCUSS')
  expect(s3.completedStages).not.toContain('RESEARCH_EVIDENCE')
  expect(s3.draft?.headline).toBeTruthy()
  expect(s3.draft?.actionSteps?.length).toBeGreaterThanOrEqual(3)
  expect(s3.draft?.rationale).toBeTruthy()
  expect(s3.draft?.fallbackPlan).toBeTruthy()
  expect(s3.draft?.items[0].id).toContain('方案一')

  // Verify zero technical field leaks in draft & proposal
  const serialized = JSON.stringify({ proposal: s3.proposal, draft: s3.draft })
  expect(serialized).not.toMatch(/rawText\.|objectiveFacts|valueConstraints|chairpersonSeal|DEFERRED|ADOPTED/)

  // Approve & finish -> check dossier has zero bare enum leaks
  await e.decide(created.id, 'APPROVE')
  e.finish(created.id, { choice: 'FOLLOW_RESOLUTION', details: '按方案一就近简餐执行' })
  const doc = dossier(e.store, created.id, e.rules, (await prefs.read()).value)
  expect(doc.markdown).toContain('核心结论')
  expect(doc.markdown).toContain('未启用外部网络调研')
  expect(doc.markdown).not.toMatch(/\b(BLOCK|HOLD|WARN|INFO|DEFERRED|ADOPTED)\b/)
})

it('主持人支持最多两轮追问及随时跳过', async () => {
  let askCount = 0
  const { e, store } = fixture('L1', (r) => {
    if (r.task === 'CLARIFY') {
      askCount++
      return {
        needClarify: true,
        summary: `第 ${askCount} 轮追问`,
        questions: [{ id: 'q' + askCount, question: '关键条件？', options: ['条件一', '条件二'], allowCustom: true }],
      }
    }
  })
  const { id } = await e.create(input)
  expect(store.get(id).status).toBe('CLARIFYING')
  await e.clarify(id, 'answer', [{ id: 'q1', question: '关键条件？', answer: '条件一' }])
  expect(store.get(id).status).toBe('CLARIFYING')
  expect(store.get(id).clarify?.round).toBe(2)
  await e.clarify(id, 'answer', [{ id: 'q2', question: '关键条件？', answer: '条件二' }])
  // Round 2 reached -> auto-moves to proposal confirmation without round 3
  expect(store.get(id).status).toBe('AWAITING_CONFIRM')
  expect(askCount).toBe(2)

  // Skip test
  const second = fixture('L1', (r) => {
    if (r.task === 'CLARIFY') {
      return {
        needClarify: true,
        summary: '追问测试',
        questions: [{ id: 'q1', question: '确认一项？', options: ['是', '否'], allowCustom: true }],
      }
    }
  })
  const s2 = await second.e.create(input)
  expect(second.store.get(s2.id).status).toBe('CLARIFYING')
  await second.e.clarify(s2.id, 'skip')
  expect(second.store.get(s2.id).status).toBe('AWAITING_CONFIRM')
  expect(second.store.get(s2.id).skippedStages).toContain('CLARIFY_LOOP')
})

it('关闭网络调研后不触发搜索或调研员调用，且未表决席位不标为缺席', async () => {
  const { e, store, calls } = fixture('L1')
  const { id } = await e.create({ ...input, researchMode: 'off' })
  await e.confirm(id, 'approve')
  expect(calls.filter((c) => c.task === 'research')).toHaveLength(0)
  expect(store.get(id).skippedStages).toContain('RESEARCH_EVIDENCE')

  // Check snapshot voteStatus before vote stage: MUST be NOT_VOTED, NEVER ABSENT
  const app = await serve(e, 0, {})
  cleanup.push(() => app.close())
  const snap = await (await fetch(app.url + '/api/sessions/' + id + '?view=god')).json()
  expect(snap.participants.every((p: { voteStatus: string; absent: boolean }) => p.voteStatus === 'NOT_VOTED' && p.absent === false)).toBe(true)
})

it('极端暂缓情况仍产出保底倾向建议与明确缺口问题', async () => {
  const { e, store, entry } = fixture('L1', (r) =>
    r.task === 'review' ? { flags: [{ level: 'BLOCK', reason: '关键时间窗口未确认' }] } : undefined,
  )
  const id = await entry()
  await e.speak(id)
  if (store.get(id).status === 'ENTRY') await e.speak(id)
  await e.decide(id, 'APPROVE')
  const res = store.get(id).committeeResolution
  expect(res?.result).toBe('DEFERRED')
  if (res?.result === 'DEFERRED') {
    expect(res.leanSuggestion).toBeTruthy()
    expect(res.missingQuestions?.length).toBeGreaterThanOrEqual(1)
    expect(res.missingQuestions?.length).toBeLessThanOrEqual(2)
  }
})

it('旧版 25k/80k/160k 设置自动迁移至宽松软提醒预算', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'yk-v22-mig-'))
  cleanup.push(async () => rmSync(dir, { recursive: true, force: true }))
  const first = runtime({} as never, { dataDir: dir, native: true }, 1)
  const p = structuredClone((await first.prefs.read()).value)
  await first.engine.close()
  const legacy = {
    ...p,
    tokens: { L1: 25000, L2: 80000, L3: 160000 },
    seconds: { L1: 180, L2: 420, L3: 720 },
  }
  delete (legacy as { budgetPolicy?: unknown }).budgetPolicy
  writeFileSync(join(dir, 'settings.json'), JSON.stringify(legacy))
  const second = runtime({} as never, { dataDir: dir, native: true }, 1)
  cleanup.push(() => second.engine.close())
  const upgraded = (await second.prefs.read()).value
  expect(upgraded.tokens).toEqual({ L1: 120000, L2: 300000, L3: 600000 })
  expect(upgraded.budgetPolicy).toBe('soft_warn')
})
