import { it, expect } from 'vitest'
import { fixture } from './fixture.js'
import { defaults } from '../src/core/preferences.js'
import { dossier } from '../src/core/dossier-exporter.js'
it.each([true, false])('正式文书按决议选择条款，模板转义，无原始模型流水 %s', async (ok) => {
  const { store, e, entry } = fixture('L1', (r) =>
    !ok && r.task === 'vote' ? { choice: 'DEFER', ids: [], reservation: '暂不建议执行' } : undefined,
  )
  const id = await entry()
  const get = () => dossier(store, id, e.rules, defaults(e.rules))
  expect(get).toThrow()
  await e.speak(id)
  await e.decide(id, ok ? 'APPROVE' : 'DEFER')
  e.finish(id, { choice: 'EXECUTE_WITH_ADJUSTMENT', details: '测试 <script>alert(1)</script>' })
  const doc = get()
  for (const s of [doc.html, doc.markdown]) {
    for (const title of [
      '第一部分',
      '第二部分',
      '第三部分',
      '六维复盘',
      '秘密123',
      ok ? '第五条' : '暂缓事由',
    ])
      expect(s).toContain(title)
    expect(s).not.toMatch(/<script>|actual_model_id|CONFIRM_GATE|USAGE|payload_json/)
  }
  expect(doc.html).toContain('@media print')
  expect(doc.number).toMatch(/YKJC〔\d{4}〕第 001 号/)
  expect(get().number).toBe(doc.number)
})
