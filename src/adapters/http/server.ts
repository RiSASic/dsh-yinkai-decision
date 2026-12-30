import { builtin, guide, preview } from '../../core/templates.js'
import { clip, parseFile, summarize } from './materials.js'
import { tally, thresholds } from '../../core/charter-engine.js'
import { stores } from '../dsh/settings.js'
import { dossier } from '../../core/dossier-exporter.js'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { z } from 'zod'
import * as t from '../../core/types.js'
import { ContextProjector } from '../../core/context-projector.js'
import type { Orchestrator } from '../../core/orchestrator.js'
import { seatName, methodology } from '../../core/methodology.js'

const root = fileURLToPath(new URL('../../../public/web/', import.meta.url))
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
}
const events = [
  'stage:changed',
  'wave:member_done',
  'gate:awaiting_confirm',
  'budget:warning',
  'session:paused',
  'session:closed',
  'checkpoint',
  'chat:message',
  'snapshot',
]
function archive(e: Orchestrator) {
  const file = join(e.store.dir, 'decisions.jsonl')
  const latest = new Map()
  if (existsSync(file))
    for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
      if (!line) continue
      const r = JSON.parse(line)
      latest.set(r.id, r)
    }
  const records = [...latest.values()].reverse()
  const total = records.length,
    adopted = records.filter((r) => r.committeeResolution.result === 'ADOPTED').length
  const assessed = records.filter(
    (r) =>
      (r.hasReservation || r.committeeResolution.reservations?.length) &&
      typeof r.minorityVerified === 'boolean',
  )
  return {
    records,
    stats: {
      total,
      adoptionRate: total ? adopted / total : 0,
      deferRate: total ? 1 - adopted / total : 0,
      overrides: records.filter((r) => r.chairpersonFinalAction.choice === 'AUTONOMOUS_OVERRIDE').length,
      minorityRate: assessed.length
        ? assessed.filter((r) => r.minorityVerified).length / assessed.length
        : null,
    },
  }
}
function snapshot(e: Orchestrator, id: string, god: boolean) {
  const s = e.store.get(id),
    map = e.store.aliases(id),
    rows = e.store.history(id)
  const participants = s.active
    .map((k) => {
      const alias = map[k],
        last = rows.findLast((a) => a.alias === alias && a.model)
      const voteAbsent = rows.some(
        (a) =>
          a.alias === alias &&
          a.kind === 'ABSENT' &&
          (a.payload as { task?: string } | undefined)?.task === 'vote',
      )
      const ballot = s.ballots[k]
      const voteStatus = ballot ? ballot.choice : voteAbsent ? 'ABSENT' : 'NOT_VOTED'
      return {
        alias,
        seat: god ? seatName(k, s.roster, s.identity) : undefined,
        model: god ? last?.model : undefined,
        ballot,
        voteStatus,
        absent: voteAbsent,
      }
    })
    .sort((a, b) => a.alias.localeCompare(b.alias))
  const drafts = rows.filter((r) => r.kind === 'DRAFT_V2' || r.kind === 'DRAFT_V3')
  const safeProposal = (p?: t.Session['proposal']) =>
    p && { ...p, nominees: god ? p.nominees : undefined }
  const gate = s.gate && {
    ...s.gate,
    result: 'tier' in s.gate.result ? safeProposal(s.gate.result) : s.gate.result,
  }
  const chat = rows.flatMap((r) => {
    const p = r.payload
    const base = {
      kind: r.kind,
      alias: r.alias,
      model: god ? r.model : undefined,
      stage: r.stage,
      id: r.artifactId,
    }
    if (r.kind === 'CONFIRM_GATE' && p.kind === 'ANON_SPEECH' && p.decision === 'approve')
      return [
        {
          ...base,
          alias: map.chairperson,
          kind: 'SELF',
          payload: { raw: p.rawText, ...p.result.speech },
        },
      ]
    if (r.kind === 'BLACKBOX_MSG' && !r.model) return []
    if (r.kind === 'EVIDENCE' && !p.brief) return []
    if (
      ![
        'CLARIFY_ASK',
        'CLARIFY_ANSWER',
        'STAGE_SKIPPED',
        'EVIDENCE',
        'ANCHOR',
        'BLACKBOX_MSG',
        'MEMBER_PLAN',
        'DRAFT_V2',
        'DRAFT_V3',
        'STAGE',
        'MAGI',
        'MAGI_UNAVAILABLE',
        'PROPOSAL_STD',
        'VETO_MOTION',
        'FLAG_REVIEW',
        'ABSENT',
      ].includes(r.kind)
    )
      return []
    return [{ ...base, payload: r.kind === 'PROPOSAL_STD' ? safeProposal(p) : p }]
  })
  const data = {
    ...s,
    chat,
    canConsult: e.canConsult(s),
    roster: undefined,
    identity: undefined,
    active: undefined,
    ballots: undefined,
    gate: undefined,
    proposal: safeProposal(s.proposal),
    participants,
    pendingConfirmation: gate,
    versions: {
      v0: s.facts,
      v1: s.proposal?.standardizedText,
      v2: drafts.find((r) => r.kind === 'DRAFT_V2')?.payload,
      v3: drafts.findLast((r) => r.kind === 'DRAFT_V3')?.payload,
    },
    needs: rows
      .filter((r) => r.kind === 'BLACKBOX_MSG' && r.payload.NEED_FACT)
      .map((r) => ({ alias: r.alias, text: r.payload.NEED_FACT })),
    motions: rows.filter((r) => r.kind === 'VETO_MOTION').map((r) => ({ alias: r.alias, ...r.payload })),
    charges: rows
      .filter((r) => r.kind === 'USAGE')
      .map((r) => ({ ...r.payload, model: god ? r.model : undefined })),
    limits: {
      ...thresholds(s.active.length),
      tokens: e.rules.tokenBudgetByTier[s.tier],
      seconds: e.rules.wallTimeBudgetSecByTier[s.tier],
      remand: e.rules.maxVetoRemands,
      budgetPolicy: e.prefs?.budgetPolicy ?? e.rules.budgetPolicy ?? 'soft_warn',
    },
    tally:
      s.draft && ['AWAITING_CHAIRPERSON', 'CLOSED'].includes(s.stage) ? tally(e.rules, s) : undefined,
  }
  if (god) return data
  const clean = e.projectorFor(s)
  return JSON.parse(JSON.stringify(data), (_, v) =>
    typeof v === 'string' && v !== 'AWAITING_CHAIRPERSON' ? clean.clean(v) : v,
  )
}
export interface Mount {
  register(
    handler: (req: IncomingMessage, res: ServerResponse, peer?: unknown) => Promise<void>,
  ): () => void
  admit(req: IncomingMessage, peer?: unknown): boolean
}
export async function serve(
  e: Orchestrator,
  start = 3790,
  env: NodeJS.ProcessEnv = process.env,
  mount?: Mount,
) {
  const settings = stores.get(e)
  const godStreams = new WeakSet<ServerResponse>()
  const streams = new Map<ServerResponse, string>()
  const send = (res: ServerResponse, event: string, data: unknown) =>
    res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')
  const notify = (id: string, event = 'snapshot', args: unknown[] = []) => {
    for (const [res, key] of streams)
      if (key === id) {
        if (event === 'chat:message' && !godStreams.has(res)) {
          const clean = e.projectorFor(e.store.get(id))
          const safe = JSON.parse(JSON.stringify(args), (key, v) =>
            key === 'model' ? undefined : typeof v === 'string' ? clean.clean(v) : v,
          )
          send(res, event, { id, event, args: safe })
        } else send(res, event, { id, event, args })
      }
  }
  let url = ''
  const cfg = e.router.config
  const models = () => ({
    chains: cfg.chains,
    models: Object.fromEntries(
      Object.entries(cfg.models).map(([key, m]) => [
        key,
        {
          model: m.model,
          ready: mount
            ? m.model !== '@default' || !!e.hostIdentities.length
            : !!m.keyEnv && !!env[m.keyEnv],
        },
      ]),
    ),
  })
  function info() {
    return {
      version: '0.3.0-rc.2',
      native: !!mount,
      panel: 'Yinkai决策',
      enabled: e.prefs?.enabled ?? true,
      url,
      runtimeMode: e.simulation?.defaultMock ? 'mock' : 'live',
      activeSessions: e.store.listSessions().filter((s) => !['CLOSED', 'CANCELLED'].includes(s.status))
        .length,
      status: 'ok',
      models: models().models,
    }
  }
  const handler = async (req: IncomingMessage, res: ServerResponse, peer?: unknown) => {
    const json = (data: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'",
    )
    if (mount) {
      if (!mount.admit(req, peer) || req.headers['sec-fetch-site'] === 'cross-site')
        return json({ error: '未获宿主授权' }, 403)
    } else {
      const origin = req.headers.origin
      if (
        !['127.0.0.1', 'localhost'].includes(req.headers.host?.split(':')[0] ?? '') ||
        req.headers.host?.split(':')[1] !== String(req.socket.localPort) ||
        (origin &&
          ![
            url,
            url.replace('127.0.0.1', 'localhost'),
            'http://localhost:5173',
            'http://127.0.0.1:5173',
          ].includes(origin)) ||
        (!origin && req.headers['sec-fetch-site'] === 'cross-site')
      )
        return json({ error: '拒绝外部来源' }, 403)
      if (origin) res.setHeader('Access-Control-Allow-Origin', origin)
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST',
          'Access-Control-Allow-Headers': 'Content-Type, Prefer',
        })
        res.end()
        return
      }
    }
    try {
      const u = new URL(req.url ?? '/', mount ? 'http://localhost' : url),
        path = mount ? u.pathname.replace(/^\/yinkai\//, '/') : u.pathname
      if (mount && !path.startsWith('/api/')) return json({}, 404)
      if (!path.startsWith('/api/')) {
        if (req.method !== 'GET') return json({ error: '只读' }, 405)
        const file = resolve(root, '.' + decodeURIComponent(path))
        if (!file.startsWith(resolve(root) + sep) && file !== resolve(root)) return json({}, 403)
        const target = existsSync(file) && statSync(file).isFile() ? file : join(root, 'index.html')
        if (!existsSync(target) || (target !== file && extname(path)))
          return json({ error: '资源不存在' }, 404)
        const data = readFileSync(target)
        res.writeHead(200, { 'Content-Type': mime[extname(target)] ?? 'application/octet-stream' })
        res.end(data)
        return
      }
      const lib = e.store.library
      const get = req.method === 'GET'
      if (get) {
        if (path === '/api/settings' && settings) return json(await settings.read())
        if (path === '/api/categories') return json(lib.categories())
        if (path === '/api/snippets') return json(lib.list())
        if (path === '/api/conversations')
          return json((await settings?.conversations.list().catch(() => [])) ?? [])
        if (path === '/api/templates')
          return json({ html: builtin('html'), md: builtin('md'), guide: guide() })
        if (path === '/api/health') return json(info())
        if (path === '/api/config/models') return json(models())
        if (path === '/api/archive') return json(archive(e))
        if (path === '/api/sessions') return json(e.store.listSessions())
      }
      if (!get && req.method !== 'POST') return json({}, 405)
      let b: Record<string, unknown> = {}
      if (!get) {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json')
          return json({ error: '需要 JSON' }, 415)
        let raw = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > (path === '/api/file' ? 7100000 : 3000000)) return json({}, 413)
        }
        b = z.record(z.string(), z.unknown()).parse(JSON.parse(raw || '{}'))
        if (path === '/api/settings' && settings) return json(settings.save(b))
        if (path === '/api/settings/open' && settings) return json(await settings.open())
        if (e.prefs && !e.prefs.enabled) return json({ error: '请先在Yinkai决策设置中启用插件' }, 409)
        if (path === '/api/templates' && e.prefs)
          return json({
            result: preview(z.enum(['html', 'md']).parse(b.format), z.string().parse(b.source), e.prefs),
          })
        if (path === '/api/categories')
          return json(
            lib.category(z.string().optional().parse(b.id), z.string().optional().parse(b.name)),
          )
        if (path === '/api/snippets')
          return json(lib.snippets(b.items ?? [], z.uuid().optional().parse(b.remove)))
        if (path === '/api/file') return json(parseFile(b))
        if (path === '/api/conversations' && settings)
          return json(
            clip(
              'DSH ' + t.text.parse(b.id),
              await settings.conversations.read(t.text.parse(b.id)),
              'C',
            ),
          )
        if (path === '/api/summarize') return json(await summarize(e, b))
        if (path === '/api/sessions') {
          const input = t.input.parse({
            ...b,
            runMode: b.runMode ?? e.prefs?.mode,
            tier: b.tier === 'AUTO' ? undefined : b.tier,
            proposalType: b.proposalType ?? b.type,
          })
          if (input.chairpersonSeal.startsWith('seal-ref:'))
            return json({ error: '请直接输入待封存预判' }, 400)
          const { id } = await e.create(input, z.uuid().optional().parse(b.parent), b.tier === 'AUTO')
          return json({ id, sessionId: id, status: e.store.get(id).status }, 201)
        }
      }
      const match = path.match(/^\/api\/sessions\/([^/]+)(?:\/([a-z]+))?$/)
      if (!match) return json({}, 404)
      const id = z.uuid().parse(match[1]),
        op = match[2],
        s = e.store.get(id)
      if (get) {
        if (op === 'export') {
          if (s.status !== 'CLOSED' || !e.prefs) return json({ error: '仅可导出已结案会议' }, 409)
          const fmt = z.enum(['html', 'md', 'json']).parse(u.searchParams.get('format'))
          const formal = fmt === 'json' ? undefined : dossier(e.store, id, e.rules, e.prefs)
          const content =
            fmt === 'json'
              ? JSON.stringify(
                  {
                    session: s,
                    history: e.store.history(id),
                    aliases: e.store.aliases(id),
                    meta: e.store.documentMeta(id),
                  },
                  null,
                  2,
                )
              : fmt === 'html'
                ? formal!.html
                : formal!.markdown
          res.writeHead(200, {
            'Content-Type':
              { html: 'text/html', md: 'text/markdown', json: 'application/json' }[fmt] +
              '; charset=utf-8',
            'Content-Disposition': 'attachment; filename="YK-' + id + '.' + fmt + '"',
          })
          res.end(content)
          return
        }
        if (!op) return json(snapshot(e, id, u.searchParams.get('view') === 'god'))
        if (op === 'minutes' && s.status === 'CLOSED') {
          const md = readFileSync(join(e.store.dir, id + '.md'), 'utf8')
          res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' })
          res.end(md)
          return
        }
        if (op === 'stream') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          })
          streams.set(res, id)
          if (u.searchParams.get('view') === 'god') godStreams.add(res)
          send(res, 'snapshot', { id, status: s.status })
          res.once('close', () => streams.delete(res))
          return
        }
        return json({}, 404)
      }
      if (op === 'delete') {
        lib.remove(id, z.uuid().parse(b.confirm))
        return json({ id })
      }
      if (op === 'metadata') {
        lib.edit(id, b)
        notify(id)
        return json({ id })
      }
      if (op === 'magi') await e.consult(id, t.text.parse(b.question))
      else if (op === 'clarify')
        await e.clarify(
          id,
          z.enum(['answer', 'skip']).parse(b.action),
          b.answers ? z.array(t.clarifyAnswer).parse(b.answers) : undefined,
        )
      else if (op === 'confirm')
        await e.confirm(
          id,
          z.enum(['approve', 'edit', 'cancel']).parse(b.action),
          t.text.optional().parse(b.editInstruction),
        )
      else if (op === 'advance') {
        if (b.modeOnly === true) e.changeMode(id, t.mode.parse(b.runMode))
        else await e.advance(id, t.mode.optional().parse(b.runMode))
      } else if (op === 'pause') {
        const text = t.text.optional().parse(b.interventionText)
        const type = z.enum(['fact', 'opinion']).optional().parse(b.interventionType)
        await e.pause(
          id,
          z.enum(['soft', 'hard']).parse(b.kind),
          text && (type === 'opinion' ? '匿名观点：' : type ? '补充事实：' : '') + text,
        )
      } else if (op === 'speak')
        await e.speak(
          id,
          z.enum(['speak', 'skip']).parse(b.action) === 'speak' ? t.text.parse(b.rawText) : undefined,
        )
      else if (op === 'decide') {
        if (b.action === 'UNSEAL') {
          if (
            !['FINAL', 'ACTION', 'CLOSED'].includes(s.status) ||
            !['AWAITING_CHAIRPERSON', 'CLOSED'].includes(s.stage)
          )
            return json({ error: '尚未进入终审' }, 403)
          const result = e.inspect(id, 'god')
          if (!('comparison' in result) || !result.comparison) throw Error()
          const c = result.comparison
          return json({
            ...c,
            analysis:
              '初稿经过 ' +
              (c.changes?.length ?? 0) +
              ' 项修订。' +
              (c.absentFromDraft.length
                ? '预判涉及但草案未保留的选项有 ' + c.absentFromDraft.join('、') + '。'
                : '请核对初始偏好是否低估执行成本。') +
              '仍有 ' +
              c.reservations.length +
              ' 条保留意见。' +
              c.note,
          })
        }
        if (b.chairpersonFinalAction)
          e.finish(
            id,
            t.action.parse(
              typeof b.chairpersonFinalAction === 'string'
                ? { choice: b.chairpersonFinalAction, details: b.details }
                : b.chairpersonFinalAction,
            ),
          )
        else
          await e.decide(
            id,
            z.enum(['APPROVE', 'DEFER', 'VETO']).parse(b.action ?? b.choice),
            z.array(t.text).optional().parse(b.ids),
            t.text.optional().parse(b.reason ?? b.vetoReason),
          )
      } else if (op === 'review')
        e.record(id, t.review.parse(b.review ?? b), z.boolean().optional().parse(b.minorityVerified))
      else return json({}, 404)
      notify(id)
      return json({ id, status: e.store.get(id).status })
    } catch (err) {
      if (res.headersSent) {
        res.end()
        return
      }
      const bad = err instanceof z.ZodError || err instanceof SyntaxError
      const missing = err instanceof Error && err.message === '会话不存在'
      json(
        {
          error: bad
            ? '输入不完整或格式无效'
            : missing
              ? '会话不存在'
              : '当前步骤无法执行该操作，请刷新并检查会话状态',
        },
        bad ? 400 : missing ? 404 : 409,
      )
    }
  }
  const server = mount ? undefined : createServer(handler)
  const off = mount?.register(handler)
  if (server) {
    for (let port = start; port <= start + 20; port++) {
      try {
        server.listen(port, '127.0.0.1')
        await once(server, 'listening')
        break
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE' || port === start + 20) throw err
      }
    }
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('监听失败')
    url = 'http://127.0.0.1:' + addr.port
  } else url = '/yinkai/api'
  const listeners = events.map((event) => {
    const fn = (id: string, ...args: unknown[]) => notify(id, event, args)
    e.on(event, fn)
    return () => e.off(event, fn)
  })
  const heart = setInterval(() => {
    for (const res of streams.keys()) res.write(': heartbeat\n\n')
  }, 15000)
  return {
    url,
    info,
    async close() {
      clearInterval(heart)
      listeners.forEach((f) => f())
      for (const res of streams.keys()) res.end()
      off?.()
      const closed = server ? new Promise<void>((ok) => server.close(() => ok())) : Promise.resolve()
      server?.closeAllConnections()
      await e.close()
      await closed
    },
  }
}
