import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { runtime } from '../dist/adapters/dsh/runtime.js'
const entry = process.env.MAGI_CORE_ENTRY ?? '../../../../magi34_workspace/core-entry.js'
const { apply } = await import(entry)
const dir = mkdtempSync(join(tmpdir(), 'yk-magi-')),
  disposers = [],
  defs = new Map()
const ctx = {
  settings: { documentPath: join(dir, 'patch.yml'), writable: true },
  llm: {
    listProviders: async () => [],
    listModels: async () => [],
    async *stream() {
      throw Error('禁止真实调用')
    },
  },
  tools: {
    register(d) {
      defs.set(d.name, d)
      return () => defs.delete(d.name)
    },
    get: (k) => defs.get(k),
    guard: () => () => {},
    execute() {
      throw Error()
    },
  },
  agentDefaultModel: { currentSelection: () => ({ provider: 'stub', model: 'stub' }) },
  get(k) {
    return this[k]
  },
  provide(k, v) {
    this[k] = v
  },
  effect(fn) {
    disposers.push(fn())
  },
  on() {
    return () => {}
  },
  emit() {},
  logger: { info() {}, warn() {}, debug() {}, error: console.error },
  systemPrompt: {
    section() {
      return () => {}
    },
    getSectionOrder() {
      return 9000
    },
  },
}
let engine
try {
  await apply(ctx, {
    llmMode: 'stub',
    stubDelayMs: 0,
    dataDir: join(dir, 'magi'),
    ledgerDir: join(dir, 'ledger'),
  })
  const r = runtime(ctx, { dataDir: join(dir, 'yinkai') }, 1)
  engine = r.engine
  const p = (await r.prefs.read()).value
  p.magiIntegration.enabled = true
  r.prefs.save(p)
  console.log(engine.advisory.detect())
  const { id } = await engine.create({
    objectiveFacts: '试用设备',
    valueConstraints: '限定时间',
    chairpersonSeal: '不可公开',
    useMock: true,
  })
  await engine.confirm(id, 'approve')
  await engine.consult(id, '是否应该先做小规模验证？')
  const result = engine.store.get(id).magi?.[0]
  assert.equal(result?.opinions.length, 3)
  assert(!JSON.stringify(result).includes('不可公开'))
  console.log(
    result.id,
    result.verdict,
    result.opinions.map((v) => v.unit + ' ' + v.stance),
  )
} finally {
  await engine?.close()
  for (const off of disposers.reverse()) if (typeof off === 'function') await off()
  rmSync(dir, { recursive: true, force: true })
}
