import { createServer } from 'node:http'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const root = process.env.DSH_HOME || join(homedir(), '.dsh')
const dir = join(root, 'profiles', 'desktop'),
  pkg = 'dsh-yinkai-decision'
const anchor = join(process.resourcesPath, 'app.asar', 'package.json')
const sdk = (name) =>
  import(
    pathToFileURL(
      join(process.resourcesPath, 'app.asar', 'node_modules/@deepseek-ai', name, 'lib/index.js'),
    ).href
  )
const { loadProfileDirectory } = await sdk('dsh-app-boot')
const profile = loadProfileDirectory('dsh', dir, anchor)
const found = profile.layers.find((layer) => layer.packageName === pkg)
assert.ok(found, JSON.stringify(profile.skippedBundles.filter((s) => s.packageName === pkg)))
assert.equal(found.patches[0].insert[0].name, pkg)
const { ClientModuleRegistry } = await sdk('dsh-client-modules')
const resolver = Object.create(ClientModuleRegistry.prototype)
Object.defineProperty(resolver, 'ctx', { value: { loader: {} } })
const src = resolver.resolveMeta(pkg, pathToFileURL(join(dir, 'package.json')).href)
assert.equal(src.meta.clientPath, join(found.packageDir, 'public/web/client.js'))
assert.equal(src.meta.inject.length, 4)
console.log('DSH ClientModuleRegistry resolved', src.meta.clientPath)
const { Context } = await sdk('cordis'),
  { ToolsService } = await sdk('dsh-tools')
const ctx = new Context()
ctx.provide('systemPrompt', {
  tools() {
    return () => {}
  },
})
const registry = new ToolsService(ctx)
const temp = mkdtempSync(join(tmpdir(), 'yk-loader-'))
try {
  const config = join(temp, 'bridge.json')
  writeFileSync(
    config,
    JSON.stringify({
      profile: 'desktop',
      dshHome: root,
      plugins: [{ name: pkg, config: { dataDir: temp, port: 0 } }],
    }),
  )
  const { createDshBridgeHost } = await import(
    pathToFileURL(join(homedir(), 'agent-tools/dsh-mcp-bridge/host.mjs')).href
  )
  const host = await createDshBridgeHost(pathToFileURL(config))
  try {
    assert.equal(host.failedPlugins.length, 0)
    assert.equal(host.loadedPlugins[0].toolsCount, 9)
    const info = await host.callTool('yinkai_workbench_info', {})
    assert.equal(info.isError, false, info.content[0].text)
    console.log('desktop SDK profile & bridge', info.content[0].text.slice(0, 110))
  } finally {
    host.dispose()
  }
  const { apply } = await import(pathToFileURL(join(found.packageDir, 'dist/index.js')).href)
  const defs = [],
    effects = []
  let route
  await apply(
    {
      webServer: {
        register(v) {
          route = v
          return () => {
            route = null
          }
        },
      },
      tools: {
        register(def) {
          defs.push(def)
          effects.push(registry.register(def))
        },
      },
      effect(f) {
        effects.push(f())
      },
    },
    { dataDir: join(temp, 'validation'), port: 0 },
  )
  try {
    assert.equal(defs.length, 9)
    const info = JSON.parse(
      await defs
        .find((d) => d.name === 'yinkai_workbench_info')
        .execute({}, { signal: AbortSignal.timeout(4000) }),
    )
    assert(info.native && info.mounted)
    assert.equal(route.path, info.url)
    const server = createServer((req, res) =>
      route.handler(req, res, req.headers.authorization ? { id: 1 } : undefined),
    )
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
    try {
      const url = 'http://127.0.0.1:' + server.address().port + info.url + '/health'
      assert.equal((await fetch(url)).status, 403)
      assert.equal((await fetch(url, { headers: { authorization: 'test' } })).status, 200)
    } finally {
      server.close()
    }
    console.log('Cordis registry: 9 tools OK')
  } finally {
    for (const fn of effects.reverse()) await fn()
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
