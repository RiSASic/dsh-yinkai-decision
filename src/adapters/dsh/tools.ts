import { currentAgent } from './magi-bridge.js'
import { personalize } from '../../core/methodology.js'
import type { ParameterSchemaSpec } from '@deepseek-ai/dsh-tools'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
// Node-only tool bridges supply the host SDK path when no Cordis resolver is active.
const { defineTool }: typeof import('@deepseek-ai/dsh-tools') =
  await import('@deepseek-ai/dsh-tools').catch((error) => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
    const resolved =
      process.env.DSH_TOOLS_PATH ??
      (resources
        ? createRequire(join(resources, 'app.asar', 'package.json')).resolve('@deepseek-ai/dsh-tools')
        : undefined)
    if (!resolved) throw error
    return import(pathToFileURL(resolved).href)
  })
import { z } from 'zod'
import * as t from '../../core/types.js'
import type { Orchestrator } from '../../core/orchestrator.js'
const str = { type: 'string' } as const,
  req = { ...str, required: true } as const
const options = (...values: string[]) => ({ ...str, enum: values })
export function tools(e: Orchestrator, info?: () => Promise<unknown>) {
  function tool(
    name: string,
    description: string,
    parameters: ParameterSchemaSpec,
    call: (input: Record<string, string>) => unknown,
  ) {
    return defineTool({
      name: 'yinkai_' + name,
      description: personalize(description, e.prefs?.identity),
      parameters,
      host: 'independent',
      timeoutMs: 750000,
      output: { schema: { type: 'string' }, render: (_, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        if (e.prefs && !e.prefs.enabled && !['inspect_session', 'workbench_info'].includes(name))
          throw Error('Yinkai决策已停用')
        const a = args as Record<string, string>
        exec.signal?.throwIfAborted()
        const stop = () => {
          if (a.id) void e.pause(a.id, 'hard').catch(() => {})
        }
        exec.signal?.addEventListener('abort', stop, { once: true })
        try {
          const result = await currentAgent.run((exec as { agent?: object }).agent, () => call(a))
          return JSON.stringify(result)
        } finally {
          exec.signal?.removeEventListener('abort', stop)
        }
      },
    })
  }
  return [
    ...(info
      ? [tool('workbench_info', '查看议事工作台地址、运行模式、活跃会话数与健康状态。', {}, info)]
      : []),
    tool(
      'create_session',
      '三栏立案，chairpersonSeal 优先使用本地生成的 seal-ref: 引用，parent 可指定已暂缓结案的会话续会。',
      {
        objectiveFacts: req,
        valueConstraints: req,
        chairpersonSeal: req,
        runMode: options(...t.mode.options),
        parent: str,
        useMock: { type: 'boolean' },
        tier: options(...t.tier.options),
        researchMode: options(...t.researchMode.options),
      },
      (a) => e.create(t.input.parse({ ...a, runMode: a.runMode ?? e.prefs?.mode }), a.parent),
    ),
    tool(
      'confirm_gate',
      '须由委员长明确确认。edit 时传入 edit 说明。',
      { id: req, decision: { ...options('approve', 'edit', 'cancel'), required: true }, edit: str },
      (a) => e.confirm(a.id, z.enum(['approve', 'edit', 'cancel']).parse(a.decision), a.edit),
    ),
    tool(
      'advance_or_run',
      '从暂停的检查点继续。',
      { id: req, runMode: options(...t.mode.options) },
      (a) => e.advance(a.id, t.mode.optional().parse(a.runMode)),
    ),
    tool(
      'pause_intervene',
      '软暂停等待波次结束，硬暂停中止。raw 为可选插话。',
      { id: req, kind: options('soft', 'hard'), raw: str },
      (a) => e.pause(a.id, z.enum(['soft', 'hard']).default('soft').parse(a.kind), a.raw),
    ),
    tool(
      'blackbox_speak',
      '不传 raw 跳过发言，L1 可指定 skipRound 跳过常规讨论。',
      { id: req, raw: str, skipRound: { type: 'boolean' } },
      (a) => e.speak(a.id, a.raw, z.boolean().optional().parse(a.skipRound)),
    ),
    tool(
      'chairperson_decide',
      '仅按委员长明确决定表决或登记执行。ids 为赞成项排序，VETO 必填 reason。',
      {
        id: req,
        choice: {
          ...options('APPROVE', 'DEFER', 'VETO', ...t.action.shape.choice.options),
          required: true,
        },
        ids: { type: 'array', items: str },
        reason: str,
        details: str,
      },
      (a) =>
        ['APPROVE', 'DEFER', 'VETO'].includes(a.choice)
          ? e.decide(
              a.id,
              z.enum(['APPROVE', 'DEFER', 'VETO']).parse(a.choice),
              z.array(t.text).optional().parse(a.ids),
              a.reason,
            )
          : e.finish(a.id, t.action.parse(a)),
    ),
    tool(
      'record_review',
      '结案后记录六维复盘。',
      {
        id: req,
        决策质量: req,
        预测准确度: req,
        执行质量: req,
        实际结果: req,
        环境变化: req,
        可迁移教训: req,
      },
      (a) => e.record(a.id, t.review.parse(a)),
    ),
    tool(
      'inspect_session',
      '查询匿名视图或完整进度、证据、费用与终审材料。',
      { id: req, view: options('god', 'blackbox') },
      (a) => e.inspect(a.id, z.enum(['god', 'blackbox']).default('blackbox').parse(a.view)),
    ),
  ]
}
