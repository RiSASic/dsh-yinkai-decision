import { it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runtime } from '../src/adapters/dsh/plugin.js'
import { serve } from '../src/adapters/http/server.js'
import { tools } from '../src/adapters/dsh/tools.js'
const clean: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const f of clean.splice(0)) await f()
})
const seal = '独立预判绝不外泄',
  body = {
    title: '试用',
    objectiveFacts: '是否购置设备',
    valueConstraints: '不超过三千',
    chairpersonSeal: seal,
    useMock: true,
  }
async function open(port = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'yk-api-'))
  const { engine } = runtime({} as never, { dataDir: dir }, 10)
  const app = await serve(engine, port, { DEEPSEEK_API_KEY: 'dummy-credential' })
  clean.push(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const req = (path: string, data?: unknown) =>
    fetch(
      app.url + '/api/' + path,
      data
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
        : {},
    )
  async function api(path: string, data?: unknown) {
    const res = await req(path, data)
    const text = await res.text()
    expect(res.ok, path + ' ' + text.slice(0, 80)).toBe(true)
    expect(text).not.toContain('dummy-credential')
    if (!JSON.stringify(data ?? {}).includes('UNSEAL')) expect(text).not.toContain(seal)
    return JSON.parse(text)
  }
  return { api, app, dir, req, engine }
}
it('端口顺延、来源、配置和工作台工具', async () => {
  const { app, api, engine } = await open()
  const second = await open(Number(new URL(app.url).port))
  expect(second.app.url).not.toBe(app.url)
  expect((await api('health')).version).toBe('0.3.0-rc.1')
  expect((await api('config/models')).models.fast.ready).toBe(true)
  expect(
    (await fetch(app.url + '/api/health', { headers: { Origin: 'https://invalid.example' } })).status,
  ).toBe(403)
  expect(
    (await fetch(app.url + '/api/health', { headers: { Origin: 'http://localhost:5173' } })).headers.get(
      'access-control-allow-origin',
    ),
  ).toBe('http://localhost:5173')
  const defs = tools(engine, async () => app.info())
  expect(defs).toHaveLength(9)
  expect(await defs[0].execute({}, { signal: new AbortController().signal } as never)).toContain(app.url)
})
it('立案、同构转译、SSE、阶段锁、归档和复盘', async () => {
  const { api, req, dir } = await open()
  const path = 'sessions/' + (await api('sessions', body)).id
  expect((await api('sessions'))[0].title).toBe('试用')
  expect((await api(path + '?view=god')).pendingConfirmation.kind).toBe('PROPOSAL')
  expect((await req(path + '/decide', { action: 'UNSEAL' })).status).toBe(403)
  const stream = await req(path + '/stream'),
    reader = stream.body!.getReader()
  await api(path + '/confirm', { action: 'edit', editInstruction: '减少预算' })
  await api(path + '/confirm', { action: 'approve' })
  const entry = await api(path)
  expect(entry.status).toBe('ENTRY')
  expect(entry.participants).toHaveLength(4)
  expect(JSON.stringify(entry)).not.toContain('rules_bottomline')
  expect((await req(path + '/decide', { action: 'UNSEAL' })).status).toBe(403)
  await api(path + '/speak', { action: 'speak', rawText: '先租用' })
  expect((await api(path)).pendingConfirmation.kind).toBe('ANON_SPEECH')
  await api(path + '/confirm', { action: 'approve' })
  const final = await api(path + '?view=god')
  expect(final.status).toBe('FINAL')
  expect(final.evidence.length).toBeGreaterThan(3)
  expect(final.versions.v2.items).toHaveLength(1)
  expect((await api(path + '/decide', { action: 'UNSEAL' })).chairpersonSeal).toBe(seal)
  await api(path + '/decide', { action: 'APPROVE' })
  await api(path + '/decide', {
    chairpersonFinalAction: { choice: 'AUTONOMOUS_OVERRIDE', details: '另行决定' },
  })
  await api(path + '/review', {
    决策质量: '好',
    预测准确度: '一般',
    执行质量: '好',
    实际结果: '达成',
    环境变化: '无',
    可迁移教训: '先试用',
    minorityVerified: true,
  })
  expect((await api('archive')).stats).toMatchObject({ total: 1, overrides: 1, minorityRate: 1 })
  expect(await (await req(path + '/minutes')).text()).toContain('先试用')
  expect(readFileSync(join(dir, 'decisions.jsonl'), 'utf8')).not.toContain(seal)
  let log = ''
  while (!log.includes('session:closed')) log += new TextDecoder().decode((await reader.read()).value)
  await reader.cancel()
  for (const event of ['stage:changed', 'wave:member_done', 'gate:awaiting_confirm'])
    expect(log).toContain(event)
  expect(log).not.toContain(seal)
})
it.each(['预算不足', '不愿意试行'])('暂停插话、修补和反否决 %s', async (reason) => {
  const { api } = await open()
  const p = 'sessions/' + (await api('sessions', { ...body, tier: 'L3', runMode: 'STEP_BY_STEP' })).id
  await api(p + '/advance', { runMode: 'AUTO_INTERRUPTIBLE' })
  await api(p + '/confirm', { action: 'approve' })
  await api(p + '/pause', { kind: 'soft', interventionText: '提前验收', interventionType: 'opinion' })
  await api(p + '/confirm', { action: 'approve' })
  await api(p + '/speak', { action: 'skip' })
  expect((await api(p)).inquiry).toBe(1)
  await api(p + '/speak', { action: 'skip' })
  await api(p + '/decide', { action: 'VETO', reason })
  await api(p + '/confirm', { action: 'approve' })
  const s = await api(p)
  if (reason.includes('预算')) expect(s.draft.body).toContain('修补条款')
  else expect(s.committeeResolution.mark).toBe('VETO_OVERRIDDEN')
})
