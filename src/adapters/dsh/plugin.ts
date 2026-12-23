import type { Context } from '@deepseek-ai/cordis'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'
import { service } from './llm-bridge.js'
import { serve, type Mount } from '../http/server.js'
import { tools } from './tools.js'
import { runtime, type Config } from './runtime.js'
export { runtime, type Config }
export const name = 'yinkai-decision'
export const inject = ['tools', 'webServer', 'connection', 'llm']

// A standalone preview may already own the database. Wait for it to drain first.
export async function apply(ctx: Context, options: Config = {}) {
  const socket = join(options.dataDir ?? join(homedir(), '.dsh', 'yinkai'), 'standalone.sock')
  if (process.platform !== 'win32' && existsSync(socket))
    await new Promise<void>((ok, fail) => {
      const client = connect(socket, () => client.write('handoff\n'))
      client.setTimeout(6000, () => client.destroy(Error('工作台移交超时')))
      client.on('error', (e: NodeJS.ErrnoException) =>
        e.code === 'ECONNREFUSED' || e.code === 'ENOENT' ? ok() : fail(e),
      )
      client.on('data', () => client.end())
      client.on('end', ok)
    })
  const web = service<{
    register(route: {
      kind: 'prefix'
      path: string
      handler: Parameters<Mount['register']>[0]
    }): () => void
  }>(ctx, 'webServer')
  const connection = service<{
    admit?: (req: unknown) => { rejection?: unknown }
    requestRejection?: (req: unknown) => unknown
  }>(ctx, 'connection')
  const mount: Mount = {
    register(handler) {
      return web?.register({ kind: 'prefix', path: '/yinkai/api', handler }) ?? (() => {})
    },
    admit(req, peer) {
      if (peer) return true
      try {
        const original =
          (connection as unknown as Record<symbol, typeof connection>)?.[
            Symbol.for('cordis.original')
          ] ?? connection
        if (original?.admit) {
          const result = original.admit(req)
          return !!result && result.rejection === undefined
        }
        return !!original?.requestRejection && original.requestRejection(req) === undefined
      } catch {
        return false
      }
    },
  }
  const { engine, env } = runtime(ctx, { ...options, native: true })
  let host
  try {
    host = await serve(engine, 0, env, mount)
  } catch (err) {
    await engine.close()
    throw err
  }
  ctx.effect(() => () => host.close())
  for (const tool of tools(engine, async () => ({ ...host.info(), mounted: !!web })))
    ctx.tools.register(tool)
}
