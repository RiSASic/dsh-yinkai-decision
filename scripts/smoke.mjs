import assert from 'node:assert/strict'
const url = process.env.BASE_URL ?? 'http://127.0.0.1:3790'
const seal = '测试私密预判-' + crypto.randomUUID()
async function call(path, data, code = 200) {
  const r = await fetch(
    url + '/api/' + path,
    data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {},
  )
  const text = await r.text()
  assert.equal(r.status, code, path + ' status ' + r.status)
  if (data?.action !== 'UNSEAL' || code !== 200) assert(!text.includes(seal))
  return JSON.parse(text)
}
assert.equal((await call('health')).version, '0.2.0')
const html = await fetch(url)
assert.equal(html.status, 200)
const assets = [...(await html.text()).matchAll(/(?:src|href)="(\/[^"]+)"/g)]
assert(assets.length >= 2)
for (const [, path] of assets) assert.equal((await fetch(url + path)).status, 200)
assert.equal((await fetch(url + '/council')).status, 200)
const p =
  'sessions/' +
  (
    await call(
      'sessions',
      {
        useMock: true,
        tier: 'L2',
        objectiveFacts: '冒烟测试 · 新设备先试后买',
        valueConstraints: '3000 元',
        chairpersonSeal: seal,
      },
      201,
    )
  ).id
await call(p + '/decide', { action: 'UNSEAL' }, 403)
assert.equal((await call(p + '?view=god')).status, 'AWAITING_CONFIRM')
await call(p + '/confirm', { action: 'approve' })
assert.equal((await call(p)).status, 'ENTRY')
await call(p + '/speak', { action: 'speak', rawText: '建议先借用一周' })
assert.equal((await call(p + '?view=god')).pendingConfirmation.kind, 'ANON_SPEECH')
await call(p + '/confirm', { action: 'approve' })
assert.equal((await call(p)).status, 'FINAL')
assert.equal((await call(p + '/decide', { action: 'UNSEAL' })).chairpersonSeal, seal)
await call(p + '/decide', { action: 'APPROVE' })
await call(p + '/decide', { chairpersonFinalAction: 'FOLLOW_RESOLUTION' })
const closed = await call(p + '?view=god')
assert.equal(closed.status, 'CLOSED')
assert.equal(closed.committeeResolution.result, 'ADOPTED')
assert((await call('archive')).records.some((r) => r.id === closed.id))
console.log(
  'HTTP 200 / + SPA + ' +
    assets.length +
    ' assets, premature reveal 403, Mock L2 → ENTRY → ANON_SPEECH → FINAL → ADOPTED → CLOSED',
)
