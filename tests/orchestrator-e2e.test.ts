import { Context } from '@deepseek-ai/cordis'
import { ToolsService } from '@deepseek-ai/dsh-tools'
import { it, expect } from 'vitest'
import { fixture, input } from './fixture.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SQLiteStore } from '../src/core/storage/sqlite-store.js'
import { tools } from '../src/adapters/dsh/tools.js'
it.each(['L1', 'L2', 'L3'] as const)('完整议事、双轨与复盘 %s', async (tier) => {
  const { e, store, entry } = fixture(tier)
  const id = await entry()
  expect(store.get(id).status).toBe('ENTRY')
  expect(store.get(id).active.length).toBe(Number(tier[1]) * 2)
  await e.speak(id)
  expect(store.get(id).status).toBe('FINAL')
  await e.decide(id, 'APPROVE')
  e.finish(id, { choice: 'AUTONOMOUS_OVERRIDE', details: '暂不买' })
  const s = store.get(id)
  expect(s.committeeResolution?.result).toBe('ADOPTED')
  expect(s.chairpersonFinalAction?.choice).toBe('AUTONOMOUS_OVERRIDE')
  s.committeeResolution = { result: 'DEFERRED', blockers: ['篡改'] }
  expect(() => store.save(s)).toThrow('locked resolution')
  e.record(id, {
    决策质量: '高',
    预测准确度: '中',
    执行质量: '高',
    实际结果: '有效',
    环境变化: '无',
    可迁移教训: '先验证',
  })
  expect(readFileSync(join(store.dir, id + '.md'), 'utf8')).toContain('先验证')
  expect(readFileSync(join(store.dir, 'decisions.jsonl'), 'utf8').trim().split('\n')).toHaveLength(2)
})
it('逐步运行、修正、插话与撤回', async () => {
  const { e, store } = fixture()
  const { id } = await e.create({ ...input, runMode: 'STEP_BY_STEP' })
  await e.advance(id)
  await e.confirm(id, 'edit', '拆分')
  await e.confirm(id, 'approve')
  await e.pause(id, 'soft', '预算变化')
  expect(store.get(id).gate?.kind).toBe('INTERVENTION')
  await e.confirm(id, 'approve')
  expect(store.get(id).notes).toHaveLength(1)
  await e.advance(id, 'AUTO_INTERRUPTIBLE')
  await e.speak(id, '建议租赁')
  await e.confirm(id, 'cancel')
  expect(store.get(id).status).toBe('ENTRY')
  await e.speak(id, undefined, true)
  expect(store.get(id).status).toBe('FINAL')
})
it.each([true, false])('反否决或修补 %s', async (overturn) => {
  const { e, entry, store } = fixture('L2', (r) =>
    r.task === 'motion' && overturn ? { choice: 'MOTION_OVERRIDE_VETO', reason: '已有验证' } : undefined,
  )
  const id = await entry()
  await e.speak(id)
  await e.decide(id, 'VETO', undefined, '缺验证')
  await e.confirm(id, 'approve')
  expect(store.get(id).remand).toBe(1)
  if (overturn)
    expect(store.get(id).committeeResolution).toMatchObject({
      result: 'ADOPTED',
      mark: 'VETO_OVERRIDDEN',
    })
  else {
    await expect(e.decide(id, 'VETO', undefined, '再次')).rejects.toThrow()
    await e.decide(id, 'DEFER')
    expect(store.get(id).committeeResolution?.result).toBe('ADOPTED')
  }
})
it('二轮质询仍有 BLOCK 强制暂缓并可续会', async () => {
  const { e, store, entry } = fixture('L3', (r) =>
    r.task === 'review' ? { flags: [{ level: 'BLOCK', reason: '超预算' }] } : undefined,
  )
  const id = await entry()
  await e.speak(id)
  expect(store.get(id).inquiry).toBe(1)
  await e.speak(id)
  await e.decide(id, 'APPROVE')
  expect(store.get(id).committeeResolution?.result).toBe('DEFERRED')
  e.finish(id, { choice: 'FOLLOW_RESOLUTION' })
  const next = await e.create(input, id)
  expect(store.get(next.id).facts).toContain('超预算')
})
it.each(['soft', 'hard'] as const)('在途暂停 %s', async (kind) => {
  let release!: () => void
  const wait = new Promise<void>((ok) => (release = ok))
  const { e, store } = fixture('L1', async (r) => {
    if (r.task === 'research') await wait
  })
  const { id } = await e.create(input)
  const running = e.confirm(id, 'approve')
  await e.pause(id, kind)
  release()
  await running
  expect(store.get(id).status).toBe('PAUSED_BY_HUMAN')
  expect(store.get(id).stage).toBe(kind === 'hard' ? 'RESEARCH_EVIDENCE' : 'BLIND_ANCHOR')
  await e.advance(id)
  expect(store.get(id).status).toBe('ENTRY')
})
it('恢复与乐观锁', async () => {
  const { entry, store } = fixture()
  const id = await entry(),
    s = store.get(id),
    old = store.get(id)
  s.status = 'RUNNING'
  store.save(s)
  expect(() => store.save(old)).toThrow('VERSION_CONFLICT')
  const other = new SQLiteStore(store.dir)
  expect(other.get(id).status).toBe('PAUSED_BY_HUMAN')
  expect(other.history(id).at(-1)).toMatchObject({ kind: 'RECOVERY_AUDIT' })
  other.close()
})
it('真实 SDK 的八个工具可定义和执行', async () => {
  const { e } = fixture()
  const defs = tools(e)
  const ctx = new Context()
  ctx.provide('systemPrompt', {
    tools() {
      return () => {}
    },
  })
  const registry = new ToolsService(ctx)
  const dispose = defs.map((d) => registry.register(d))
  dispose.forEach((fn) => fn())
  expect(new Set(defs.map((d) => d.name)).size).toBe(8)
  const data = await defs[0].execute(input, { signal: new AbortController().signal } as never)
  expect(JSON.parse(String(data)).status).toBe('AWAITING_CONFIRM')
})
it('软预算仅提醒不误杀，超限暂停模式可由用户决定继续', async () => {
  const { e, store } = fixture()
  e.rules.tokenBudgetByTier.L1 = 10
  e.rules.budgetPolicy = 'soft_warn'
  const { id } = await e.create(input)
  expect(store.get(id).status).toBe('AWAITING_CONFIRM')
  expect(store.get(id).budgetWarning).toBe('EXCEEDED')
  await e.confirm(id, 'approve')
  await e.speak(id)
  expect(store.get(id).status).toBe('FINAL')
  await e.decide(id, 'APPROVE')
  expect(store.get(id).committeeResolution?.result).toBe('ADOPTED')

  const second = fixture()
  second.e.rules.tokenBudgetByTier.L1 = 10
  second.e.rules.budgetPolicy = 'pause_before_exceed'
  const s2 = await second.e.create(input)
  await second.e.confirm(s2.id, 'approve')
  expect(second.store.get(s2.id).status).toBe('PAUSED_BY_HUMAN')
  expect(second.store.get(s2.id).budgetPaused).toBe(true)
  expect(second.store.get(s2.id).committeeResolution).toBeUndefined()
  await second.e.advance(s2.id)
  await second.e.speak(s2.id)
  expect(second.store.get(s2.id).status).toBe('FINAL')
})
it('底线委员票单无效则挂起，仅补齐缺席票', async () => {
  let failed = true
  const { e, store, calls, entry } = fixture('L2', (r) =>
    r.task === 'vote' && r.role === 'rules_bottomline' && failed ? {} : undefined,
  )
  const id = await entry()
  await e.speak(id)
  expect(store.get(id).status).toBe('PAUSED_BY_HUMAN')
  expect(store.get(id).stage).toBe('VOTE_AND_FINALIZE')
  failed = false
  await e.advance(id)
  expect(store.get(id).status).toBe('FINAL')
  expect(calls.filter((r) => r.task === 'vote' && r.role === 'dialectical')).toHaveLength(1)
})
it('升级档位与靶向补查上限', async () => {
  let requested = false
  const { e, store, entry, calls } = fixture('L1', (r) => {
    if (!requested && r.task === 'anchor') {
      requested = true
      return { angle: '试用', keyDoubt: '预算', openQuestion: '超支', request: 'REQUEST_ESCALATION' }
    }
    if (r.task === 'discuss') {
      const aliases = r.user.match(/M-0[1-7]/g)!
      const self = r.user.match(/&quot;self&quot;:&quot;(M-0\d)/)?.[1]
      return {
        reply: '@' + aliases.find((k) => k !== self) + ' 预算呢',
        claim: '存疑',
        reason: '参数',
        NEED_FACT: '价格',
      }
    }
    if (r.task === 'review') return { flags: [{ level: 'HOLD', reason: '未知' }] }
  })
  const id = await entry()
  expect(store.get(id).tier).toBe('L2')
  await e.speak(id)
  await e.speak(id)
  expect(store.get(id).supplements).toBe(1)
  expect(calls.filter((r) => r.task === 'research' && r.user.includes('定向补查'))).toHaveLength(1)
})
it('插件卸载时中断模型并保存可恢复检查点', async () => {
  const { e, store } = fixture('L1', (r) =>
    r.task === 'research'
      ? new Promise((ok) => r.signal.addEventListener('abort', () => ok(undefined)))
      : undefined,
  )
  const { id } = await e.create(input)
  const running = e.confirm(id, 'approve')
  await e.close()
  await running
  const db = new SQLiteStore(store.dir)
  expect(db.get(id).status).toBe('PAUSED_BY_HUMAN')
  db.close()
})
