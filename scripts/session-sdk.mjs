import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { conversations } from '../dist/adapters/dsh/conversations.js'
const { SessionQueryEngine } = await import(
  pathToFileURL(
    join(process.resourcesPath, 'app.asar/node_modules/@deepseek-ai/dsh-session-query/lib/index.js'),
  ).href
)
const header = { id: 'test-session', createdAt: 123 }
const events = [
  {
    surfaceOp: 'append',
    type: 'user/message',
    data: {
      id: 'u1',
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: '预算800元' }],
    },
  },
  {
    surfaceOp: 'append',
    type: 'assistant/message',
    data: {
      message: {
        id: 'a1',
        source: { kind: 'model', provider: 'local', model: 'demo' },
        role: 'assistant',
        content: [{ type: 'text', text: '建议短租' }],
      },
    },
  },
  { type: 'session/title', data: { title: '测试会议', messageSeqs: [0], source: { kind: 'user' } } },
].map((e, seq) => ({ ...e, seq, time: 123 + seq }))
const source = { header, events, inheritedEventCount: 0 }
const query = Object.create(SessionQueryEngine.prototype)
query._corpus = {
  listSessions: async () => [{ header }],
  load: async () => source,
  projectMany: async (ids, f) => ids.map(() => ({ status: 'fulfilled', value: f(source) })),
}
console.log('surface events', (await query.readSurface(header.id)).events.length)
console.log(await query.readTitle(header.id))
const c = conversations({ sessionQuery: query })
assert.equal((await c.list())[0].title, '测试会议')
assert.equal(await c.read(header.id), '用户：预算800元\n助手：建议短租')
console.log('DSH SessionQueryEngine readSurface / readTitle / listSessions OK (synthetic corpus)')
