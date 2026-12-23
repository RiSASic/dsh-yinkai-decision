import { conversations } from './conversations.js'
import { preview } from '../../core/templates.js'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { defaults, preferences, type Preferences } from '../../core/preferences.js'
import { methodology, framework } from '../../core/methodology.js'
import type { Orchestrator } from '../../core/orchestrator.js'
import { catalog, defaultRoute } from './llm-bridge.js'
import { magiBridge } from './magi-bridge.js'
export function settings(ctx: unknown, e: Orchestrator, host: boolean) {
  const path = join(e.store.dir, 'settings.json')
  const initial = defaults(e.rules)
  initial.mock = e.simulation?.defaultMock ?? true
  const old = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : initial
  let migrated = false
  if (!old.identity) {
    migrated = true
    if (old.heading === '引开议事委员会') old.heading = initial.heading
    for (const k of Object.keys(initial.members))
      old.members[k] = { ...initial.members[k], ...old.members[k] }
  }
  if (!old.budgetPolicy) {
    migrated = true
    old.budgetPolicy = 'soft_warn'
    if (old.tokens?.L1 === 25000 && old.tokens?.L2 === 80000 && old.tokens?.L3 === 160000) {
      old.tokens = { ...initial.tokens }
    }
    if (old.seconds?.L1 === 180 && old.seconds?.L2 === 420 && old.seconds?.L3 === 720) {
      old.seconds = { ...initial.seconds }
    }
  }
  let value = preferences.parse(old)
  function activate(p: Preferences) {
    value = e.prefs = p
    e.rules.budgetPolicy = p.budgetPolicy
    e.rules.tokenBudgetByTier = p.tokens
    e.rules.wallTimeBudgetSecByTier = p.seconds
    if (e.simulation) e.simulation.defaultMock = p.mock
    if (host) {
      const current = defaultRoute(ctx)
      e.hostIdentities = current ? [current.model, current.provider].filter((v) => v.length > 2) : []
      const cfg = e.router.config
      cfg.models = {}
      cfg.chains = {}
      for (const role of Object.keys(p.bindings)) {
        const b = p.bindings[role]
        cfg.chains[role] = [b.primary ?? { model: '@default' }, ...(b.fallback ? [b.fallback] : [])].map(
          (v, i) => {
            const id = role + '-' + i
            cfg.models[id] = { ...v, usdPerMillion: b.usdPerMillion ?? undefined }
            return id
          },
        )
      }
    }
    e.router.settings = p
    if (e.simulation) e.simulation.router.settings = p
  }
  function save(data: unknown) {
    const next = preferences.parse(data)
    for (const f of ['html', 'md'] as const) if (next.document[f]) preview(f, next.document[f], next)
    writeFileSync(path + '.new', JSON.stringify(next, null, 2) + '\n', { mode: 0o600 })
    renameSync(path + '.new', path)
    activate(next)
    return next
  }
  if (!existsSync(path) || migrated) save(value)
  else activate(value)
  e.advisory = magiBridge(ctx, () => value.magiIntegration)
  return {
    path,
    conversations: conversations(ctx),
    save,
    async read() {
      return {
        value,
        methodology,
        defaults: initial,
        framework,
        host,
        catalog: await catalog(ctx),
        magi: e.advisory?.detect(),
        tiers: e.rules.tiers,
        active: e.store.listSessions().filter((s) => s.status === 'RUNNING').length,
        path,
      }
    },
    async open() {
      if (!host) return { opened: false, path }
      const command =
        process.platform === 'darwin'
          ? 'open'
          : process.platform === 'win32'
            ? 'notepad.exe'
            : 'xdg-open'
      const opened = await new Promise<boolean>((ok) => {
        const proc = spawn(command, [path], { stdio: 'ignore', detached: true })
        proc.once('error', () => ok(false))
        proc.once('spawn', () => {
          proc.unref()
          ok(true)
        })
      })
      return { opened, path }
    },
  }
}
export const stores = new WeakMap<Orchestrator, ReturnType<typeof settings>>()
