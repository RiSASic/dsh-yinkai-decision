import { runtime } from './adapters/dsh/runtime.js'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { once } from 'node:events'
import { serve } from './adapters/http/server.js'
import type { Context } from '@deepseek-ai/cordis'
const { engine, env } = runtime({} as Context, {
  dataDir: process.env.YINKAI_DATA_DIR,
  runtimeMode: process.env.YINKAI_MODE === 'live' ? 'live' : 'mock',
})
const app = await serve(engine, Number(process.env.YINKAI_PORT ?? 3790), env)
const control = createServer((socket) => {
  socket.setTimeout(2000, () => socket.destroy())
  socket.once('data', async (data) => {
    if (data.toString() !== 'handoff\n') {
      socket.destroy()
      return
    }
    control.close()
    await app.close()
    socket.end('ok')
  })
  socket.on('error', () => socket.destroy())
})
if (process.platform !== 'win32') {
  control.listen(join(engine.store.dir, 'standalone.sock'))
  await once(control, 'listening')
}
console.log(app.url)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    if (control.listening) control.close()
    void app.close()
  })
