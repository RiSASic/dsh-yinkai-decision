import { user } from './methodology.js'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
export type Format = 'html' | 'md'
export const builtin = (fmt: Format) =>
  readFileSync(new URL('../../templates/default-dossier.' + fmt, import.meta.url), 'utf8')
export const guide = () => readFileSync(new URL('../../docs/TEMPLATE_GUIDE.md', import.meta.url), 'utf8')
type Row = Record<string, unknown>
type Node = { text?: string; key?: string; op?: string; children?: Node[] }
const keys =
  'heading number date tier stamp mode title facts constraints resolution decision signature user moderator researcher group member discussion cost review adopted deferred blocks evidence risks advisors section part sub paragraph table footer value rows key id source excerpt limitations level reason name alias model'.split(
    ' ',
  )
const lists = ['blocks', 'rows', 'evidence', 'risks', 'advisors']
function validateHtml(s: string) {
  const rest = s.replace(
    /<!doctype html>|<meta charset="utf-8">|<\/?(?:html|head|body|title|main|header|footer|section|article|h[1-6]|ul|ol|li|div|span|p|em|b|strong|i|hr|br|table|tbody|thead|tr|th|td|style|pre|small|blockquote)(?: (?:lang|class|id)="[\w -]+")*>/gi,
    '',
  )
  if (
    rest.includes('<') ||
    /url\s*\(|@import|expression\s*\(|javascript:|\\|\/\*|image-set\s*\(/i.test(
      s.replace(/<style>[\s\S]*?<\/style>/gi, (v) => v.replace(/\s/g, '')),
    )
  )
    throw Error('模板含不安全标签、属性或外部资源')
}
export function render(source: string, format: Format, data: Row, printable = false) {
  if (
    source
      .replace(/<style>[\s\S]*?<\/style>/gi, '')
      .replace(/\{\{[^{}]*\}\}/g, '')
      .includes('}}')
  )
    throw Error('括号未配对')
  if (!source.trim() || source.length > 100000) throw Error('模板长度无效')
  if (format === 'html') {
    validateHtml(source)
    if ((source.match(/<style>[\s\S]*?<\/style>/gi) ?? []).some((v) => v.includes('{{')))
      throw Error('禁止样式插值')
  } else if (/<|javascript:|!\[/.test(source)) throw Error('Markdown 禁止原生标签或图片')
  const root: Node[] = []
  const stack: { op: string; nodes: Node[] }[] = [{ op: '', nodes: root }]
  for (const text of source.split(/(\{\{[^{}]*\}\})/g)) {
    const nodes = stack.at(-1)!.nodes
    if (!text.startsWith('{{')) {
      if (text.includes('{{')) throw Error('括号未配对')
      nodes.push({ text })
      continue
    }
    const cmd = text.slice(2, -2).trim()
    if (cmd.startsWith('/')) {
      if (stack.length < 2 || stack.pop()!.op !== cmd.slice(1)) throw Error('块未配对')
      continue
    }
    const [, op, key] = cmd.match(/^(?:#(if|each)\s+)?(\w+)$/) ?? []
    if (!keys.includes(key) || (op === 'each' && !lists.includes(key)) || stack.length > 8)
      throw Error('模板变量或层级无效 ' + cmd)
    const children: Node[] = []
    nodes.push({ op, key, children })
    if (op) stack.push({ op, nodes: children })
  }
  if (stack.length !== 1) throw Error('模板缺少结束块')
  let out = '',
    steps = 0
  function emit(nodes: Node[], scope: Row) {
    for (const n of nodes) {
      if (++steps > 100000 || out.length > 4000000) throw Error('模板展开过大')
      const val = n.key && Object.hasOwn(scope, n.key) ? scope[n.key] : undefined
      if (n.op === 'if') {
        if (val) emit(n.children!, scope)
      } else if (n.op === 'each') {
        if (Array.isArray(val)) for (const row of val) emit(n.children!, { ...scope, ...row })
      } else if (n.text !== undefined) out += n.text
      else {
        const safe = String(val ?? '')
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;')
          .replaceAll("'", '&#39;')
        out +=
          format === 'html'
            ? safe.replaceAll('\n', '<br>')
            : safe.replace(/([\\`*_{}\[\]()|#~!])/g, '\\$1').replaceAll('\n', '<br>')
      }
    }
  }
  emit(root, data)
  if (format === 'html') {
    validateHtml(out.replace(/>[^<]*/g, '>'))
    if (printable) {
      const nonce = randomBytes(18).toString('base64')
      const policy =
        '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; base-uri &apos;none&apos;; script-src &apos;nonce-' +
        nonce +
        '&apos;">'
      out = /^<!doctype html>/i.test(out)
        ? out.replace(/^<!doctype html>/i, '<!doctype html>' + policy)
        : policy + out
      const button =
        '<button id="ykprint">打印 / 存为 PDF</button><style>@media print{#ykprint{display:none}}</style><script nonce="' +
        nonce +
        '">document.getElementById("ykprint").onclick=()=>window.print()</script>'
      out = out.includes('<body>') ? out.replace('<body>', '<body>' + button) : out + button
    } else
      out =
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">` +
        out
  }
  return out
}
export function preview(fmt: Format, source: string, p: import('./preferences.js').Preferences) {
  const i = p.identity
  const data = {
    ...p.document,
    heading: p.heading,
    number: p.prefix + '〔2026〕第 001 号',
    date: '2026-12-23',
    tier: 'L2',
    stamp: '通过',
    mode: '模拟会议',
    title: '设备更新评估',
    facts: '现有设备续航不足',
    constraints: '试用期七天',
    resolution: '先试用，再评估',
    decision: '按决议执行',
    signature: p.document.signature || user(i),
    user: user(i),
    moderator: i.moderatorTitle,
    researcher: i.researcherTitle,
    member: i.memberRoleTitle,
    group: i.groupTitle,
    adopted: true,
    deferred: false,
    evidence: [{ id: 'E-01', source: '实测', excerpt: '续航三小时', limitations: '样本有限' }],
    advisors: [{ alias: 'M-01', name: i.memberRoleTitle, model: 'Mock' }],
    risks: [{ level: 'WARN', reason: '维护成本' }],
    blocks: [
      { section: true, value: '第一部分　会议纪要' },
      { paragraph: true, value: '设备更新评估' },
      ...(p.document.cost ? [{ paragraph: true, value: 'Mock · 模拟无费用' }] : []),
      ...(p.document.discussion ? [{ paragraph: true, value: 'M-01 建议先借用' }] : []),
      { part: true, value: '第二部分　' + i.groupTitle + '决议案' },
      { paragraph: true, value: '先试用，再评估' },
      { part: true, value: '第三部分　决定文件' },
      { footer: true, value: p.document.signature || user(i) },
      ...(p.document.review ? [{ table: true, rows: [{ key: '决策质量', value: '待复盘' }] }] : []),
    ],
  }
  return render(source || builtin(fmt), fmt, data)
}
