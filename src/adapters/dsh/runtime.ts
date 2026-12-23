import type { Context } from '@deepseek-ai/cordis'
import { simulation } from '../http/mock.js'
import { settings, stores } from './settings.js'
import { service } from './llm-bridge.js'
import { join } from 'node:path'
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { parse } from 'yaml'
import { config, charter } from '../../core/types.js'
import { SQLiteStore } from '../../core/storage/sqlite-store.js'
import { Orchestrator } from '../../core/orchestrator.js'
import { Router } from '../../core/router.js'
import { bridge } from './llm-bridge.js'
import { research } from './research-bridge.js'
export interface Config {
  native?: boolean
  runtimeMode?: 'mock' | 'live'
  port?: number
  configPath?: string
  charterPath?: string
  dataDir?: string
  researchFiles?: string[]
  webSearch?: boolean
}
function yaml(file: string | undefined, base: string) {
  return parse(
    readFileSync(file ?? new URL('../../../' + base + '.default.yaml', import.meta.url), 'utf8'),
  )
}
export function runtime(ctx: Context, options: Config = {}, ms?: number) {
  const base = options.dataDir ?? join(homedir(), '.dsh', 'yinkai')
  const local = join(base, 'config.yaml')
  const env: NodeJS.ProcessEnv = options.native ? {} : process.env
  const cfg = config.parse(
    yaml(options.configPath ?? (!options.native && existsSync(local) ? local : undefined), 'config'),
  )
  const rules = charter.parse(yaml(options.charterPath, 'charter'))
  const router = new Router(cfg, bridge(ctx, env, options.native))
  const db = new SQLiteStore((options.dataDir ?? cfg.dataDir).replace(/^~\//, homedir() + '/'))
  const engine = new Orchestrator(
    db,
    router,
    rules,
    research(
      { web: service(ctx, 'web'), fs: service(ctx, 'fs') },
      options.researchFiles ?? [],
      options.webSearch ?? true,
    ),
    simulation(cfg, options.runtimeMode !== 'live', ms),
  )
  const prefs = settings(ctx, engine, !!options.native)
  stores.set(engine, prefs)
  return { engine, env, prefs }
}
