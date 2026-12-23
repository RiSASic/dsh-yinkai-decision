import { spawnSync } from 'node:child_process'
import { z } from 'zod'
import { material, text } from '../../core/types.js'
import { ContextProjector } from '../../core/context-projector.js'
import type { Orchestrator } from '../../core/orchestrator.js'
import { exported } from '../dsh/conversations.js'
export function clip(source: string, raw: string, kind: 'C' | 'F') {
  const v = raw.trim()
  if (!v) throw Error('无可读正文')
  return material.parse({
    kind,
    source,
    originalExcerpt:
      v.length <= 24000
        ? v
        : v.slice(0, 7900) +
          '\n…\n' +
          v.slice(Math.floor(v.length / 2) - 3950, Math.floor(v.length / 2) + 3950) +
          '\n…\n' +
          v.slice(-7900),
    limitations:
      v.length <= 24000 ? '外部材料，未经独立核验' : '超长正文已截取开头、中段及结尾，需核对原件',
  })
}
export function parseFile(input: unknown) {
  const { source, content, kind } = z
    .object({ source: text.max(300), content: text.max(7000000), kind: z.enum(['C', 'F']) })
    .parse(input)
  const data = Buffer.from(content, 'base64')
  if (data.length > 5242880 || !data.length) throw Error('文件大小无效')
  let raw = ''
  if (/\.pdf$/i.test(source)) {
    const r = spawnSync('pdftotext', ['-enc', 'UTF-8', '-', '-'], {
      input: data,
      timeout: 12000,
      maxBuffer: 16000000,
    })
    if (r.status !== 0) throw Error('PDF 解析失败')
    raw = r.stdout.toString()
  } else {
    if (
      !/\.(md|markdown|txt|json|ya?ml|csv|ts|tsx|js|jsx|mjs|cjs|py|go|java|cpp|c|h|hpp|cs|rs|sh|sql|rb|php|swift|kt|vue|css|html|toml|xml|r|m)$/i.test(
        source,
      )
    )
      throw Error('格式不支持')
    raw = new TextDecoder('utf-8', { fatal: true }).decode(data)
    if (kind === 'C' && /\.json$/i.test(source)) raw = exported(raw)
  }
  return clip(source, raw, kind)
}
const summary = z.object({
  title: text.max(160),
  objectiveFacts: text,
  initialDraft: text,
  valueConstraints: text,
})
export async function summarize(e: Orchestrator, b: unknown) {
  const { materials, useMock } = z
    .object({ materials: z.array(material).min(1).max(12), useMock: z.boolean() })
    .parse(b)
  const inputs = materials.map((r, j) => ({
    ...r,
    evidence_id: r.kind + '-' + String(j + 1).padStart(2, '0'),
  }))
  if (useMock) {
    const lines = materials.flatMap((m) =>
      m.originalExcerpt
        .split(/[\n。]+/)
        .map((x) => x.replace(/^(用户|助手|user|assistant)[:：]|^#+/, '').trim())
        .filter(Boolean),
    )
    return summary.parse({
      title: (lines[0] ?? materials[0].source).slice(0, 60),
      objectiveFacts: materials
        .map((m) => m.source + ' · ' + m.originalExcerpt.slice(0, 380))
        .join('\n'),
      initialDraft:
        lines
          .filter((l) => /建议|方案|计划|优先|先|试行/.test(l))
          .slice(0, 4)
          .join('。') || '先小范围验证：' + lines.at(-1)?.slice(0, 180),
      valueConstraints:
        lines
          .filter((l) => /预算|时间|期限|不得|限制|成本|元|小时/.test(l))
          .slice(0, 5)
          .join('。') || '待确认预算、时间与不可逆损失上限。',
    })
  }
  const result = await e.router.call(
    'moderator',
    'import',
    '你是' +
      (e.prefs?.identity.moderatorTitle ?? '主持人') +
      '。仅提炼公开材料中已有事实、目标、约束与初版方案，未知标注待确认。',
    new ContextProjector().render({}, inputs),
    summary,
    AbortSignal.timeout(90000),
    () => {},
  )
  if (result.status !== 'OK') throw Error('总结失败')
  return result.value
}
