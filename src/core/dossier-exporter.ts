import type { SQLiteStore } from './storage/sqlite-store.js'
import type { Preferences } from './preferences.js'
import type { Charter } from './types.js'
import { methodology } from './methodology.js'
import { tally } from './charter-engine.js'
import { builtin, render } from './templates.js'
import { modern, personalize, user, seatName } from './methodology.js'
import { thresholds } from './charter-engine.js'
const label = {
  FOLLOW_RESOLUTION: '按委员会决议执行',
  EXECUTE_WITH_ADJUSTMENT: '带微调执行',
  AUTONOMOUS_OVERRIDE: '委员长自主裁决另行处理',
}
const tierLabel: Record<string, string> = {
  L1: '轻决策（L1）',
  L2: '标准决策（L2）',
  L3: '深度决策（L3）',
}
const flagLabel: Record<string, string> = {
  BLOCK: '红线阻断',
  HOLD: '待核查',
  WARN: '风险提醒',
  INFO: '参考提示',
}
export function dossier(db: SQLiteStore, id: string, rules: Charter, prefs: Preferences) {
  const s = db.get(id),
    r = s.committeeResolution,
    a = s.chairpersonFinalAction
  if (s.status !== 'CLOSED' || !r || !a) throw Error('尚未结案')
  const meta = db.documentMeta(id),
    date = meta.closed.slice(0, 10)
  const title = prefs.heading + ' · 决策文书',
    number = prefs.prefix + '〔' + meta.year + '〕第 ' + meta.serial + ' 号'
  const stamp = r.result === 'DEFERRED' ? '暂缓审议' : r.mark ? '2/3 多数锁定' : '通过'
  const i = prefs.identity ?? modern,
    opts = prefs.document
  const blocks: Record<string, unknown>[] = []
  const name = (k: string) => seatName(k, s.roster, i)
  function h(v: string, l = 3) {
    blocks.push({
      [l === 3 ? 'sub' : v.startsWith('第一部分') ? 'section' : 'part']: true,
      value: personalize(v, i),
    })
  }
  function p(value: string) {
    blocks.push({ paragraph: true, value })
  }
  function table(rows: string[][]) {
    blocks.push({
      table: true,
      rows: rows.map(([k, v]) => ({ key: personalize(k, i), value: v || '　' })),
    })
  }
  const aliases = db.aliases(id),
    log = db.history(id),
    threshold = thresholds(s.active.length)
  const ai = Object.values(s.ballots).filter((v) => !!v),
    all = s.chair ? [...ai, s.chair] : ai
  const present = ai.length + 1
  const personnel = s.active.map((k) => {
    const alias = aliases[k],
      model = log.findLast((x) => x.alias === alias && x.kind === 'BALLOT')?.model
    const voteAbsent = log.some(
      (x) =>
        x.alias === alias && x.kind === 'ABSENT' && (x.payload as { task?: string })?.task === 'vote',
    )
    const statusText = s.ballots[k] ? model || '已投票' : voteAbsent ? '表决缺席' : '未进入表决'
    return alias + ' ' + name(k) + '（' + statusText + '）'
  })
  const moderator = log.find((x) => x.kind === 'CONFIRM_GATE' && x.model)?.model
  const researchers = [
    ...new Set(log.filter((x) => x.kind === 'EVIDENCE' && x.model).map((x) => x.model)),
  ]
  h('第一部分　会议纪要', 2)
  table([
    ['会议编号', id],
    ['召开时间', meta.opened + ' UTC'],
    ['议题名称', s.title || s.facts.split('\n')[0]],
    ['会议级别', tierLabel[s.tier] ?? s.tier],
    ['程序主持', i.moderatorTitle + (opts.cost ? ' · ' + (moderator ?? '未记录') : '')],
    [
      '调研支撑',
      s.skippedStages?.includes('RESEARCH_EVIDENCE')
        ? '本次未启用外部网络调研（已跳过）'
        : i.researcherTitle + (opts.cost ? ' · ' + (researchers.join('、') || '无有效返回') : ''),
    ],
    [
      '参会情况',
      '应到 ' +
        threshold.total +
        ' 人，实到 ' +
        present +
        ' 人（含' +
        user(i) +
        '，按有效出席票单统计）',
    ],
    ...(opts.cost
      ? [
          ['委员与履职模型', personnel.join('\n')],
          [
            '耗时与费用',
            (s.elapsed / 1000).toFixed(2) +
              ' 秒 · ' +
              s.tokens +
              ' Token · ' +
              (s.useMock
                ? '模拟无费用'
                : s.cost
                  ? '已记录估算 USD ' + s.cost.toFixed(6)
                  : '未取得可靠报价'),
          ],
        ]
      : [['参会席位', s.active.map(name).join('、')]]),
  ])
  h('一、议题背景与边界约束')
  p(s.facts)
  p('价值目标及约束：' + s.values)
  for (const note of s.notes) p('补充记录：' + note)
  h('二、独立调研与关键证据要点')
  p(s.brief.trim() || '未取得有效简报。')
  for (const x of s.evidence.filter((x) => !x.evidence_id.startsWith('MAGI-')))
    p(
      '[' +
        x.evidence_id +
        '] ' +
        x.source +
        '　' +
        ([s.facts, s.values].includes(x.originalExcerpt)
          ? '见第一节。'
          : x.originalExcerpt.slice(0, 300)) +
        (x.originalExcerpt.length > 300 ? '……' : '') +
        '（局限：' +
        x.limitations +
        '）',
    )
  h('三、委员审议与主要讨论要点')
  if (opts.discussion)
    for (const batch of s.messages)
      for (const [alias, v] of Object.entries(batch)) p(alias + '　' + v.reply + ' ' + v.claim)
  for (const d of s.draft?.diff ?? []) p('草案修正（' + d.from.join('、') + '）：' + d.change)
  if (s.magi?.length) {
    h('专项裁断参考')
    for (const m of s.magi) {
      p('[' + m.id + '] ' + m.question + '　' + m.verdict)
      if (m.key) p('MAGI · ' + m.key + ' · ' + (m.status ?? '') + ' · ' + (m.confidence ?? ''))
      for (const point of m.blindSpots ?? []) p('待补充信息 · ' + point)
      if (m.parentSessionId) p('父会话 · ' + m.parentSessionId)
      for (const [phase, ids] of Object.entries(m.childSessionIds ?? {}))
        for (const [unit, id] of Object.entries(ids)) p(phase + ' · ' + unit + ' · ' + id)
      for (const o of m.opinions) p(o.unit + ' · ' + o.stance + '　' + o.reason)
    }
  }
  h('四、保留意见与风险警示')
  const minority = s.active.filter((k) => s.ballots[k]?.reservation)
  for (const k of minority) p(name(k) + '：' + s.ballots[k]!.reservation)
  for (const f of s.flags) p((flagLabel[f.level] ?? f.level) + '　' + f.reason)
  if (!minority.length && !s.flags.length) p('本次未记录保留意见与红旗。')
  h('第二部分　委员会决议案', 2)
  h('表决程序与票型统计')
  const count = (choice: string) => all.filter((v) => v.choice === choice).length
  p(
    '固定应到 ' +
      threshold.total +
      ' 人，实到 ' +
      present +
      ' 人。通过线 ' +
      threshold.pass +
      ' 票；反否决线 ' +
      threshold.override +
      ' 张' +
      i.memberRoleTitle +
      '票。赞成 ' +
      count('APPROVE') +
      ' 票，反对（主张暂缓）' +
      count('DEFER') +
      ' 票，弃权 ' +
      count('ABSTAIN') +
      ' 票，缺席 ' +
      (threshold.total - present) +
      ' 人。' +
      (!s.chair ? user(i) + '未投普通票。' : ''),
  )
  if (s.draft)
    tally(rules, s).rounds.forEach((round, i) =>
      p(
        '第 ' +
          (i + 1) +
          ' 轮各项赞成票：' +
          Object.entries(round)
            .map(([k, v]) => k + ' ' + v + ' 票')
            .join('，') +
          '。',
      ),
    )
  if (s.remand) {
    const motions = log.filter((x) => x.kind === 'VETO_MOTION')
    p(
      user(i) +
        '行使附理由否决权：' +
        s.defects?.join('；') +
        '。支持推翻 ' +
        motions.filter((x) => x.payload.choice === 'MOTION_OVERRIDE_VETO').length +
        ' 票。' +
        (r.result === 'ADOPTED' && r.mark
          ? '达到反否决门槛，锁定原方案。'
          : '未推翻否决，按重议程序处理。'),
    )
  }
  if (r.result === 'ADOPTED') {
    const d = r.draft
    h('第一条　决议目标与范围')
    p(s.proposal?.goal || s.facts)
    p(
      '执行范围仅限以下通过事项：' +
        d.items
          .filter((v) => r.accepted.includes(v.id))
          .map((v) => v.id + ' ' + v.content)
          .join('；'),
    )
    h('第二条　实施方案与核心改进')
    if (d.headline) p('核心结论：' + d.headline)
    if (d.actionSteps?.length)
      p('执行步骤：\n' + d.actionSteps.map((x, idx) => `${idx + 1}. ${x}`).join('\n'))
    else p(d.body)
    if (d.rationale) p('选择理由：' + d.rationale)
    for (const x of d.diff) if (!d.body.includes(x.change)) p(x.change)
    h('第三条　实施前置条件')
    p(d.prerequisites)
    h('第四条　验收标准')
    p(d.acceptance)
    h('第五条　止损线与边界禁令')
    p(d.fallbackPlan || d.stopLoss)
    p(d.prohibitions?.join('；') || '不得突破本议案已确认的硬约束。')
  } else {
    h('第一条　暂缓事由与当前倾向')
    p('本议案尚未满足议事规程规定的通过条件，暂缓审议。')
    if (r.leanSuggestion) p('现有信息下的倾向建议：' + r.leanSuggestion)
    h('第二条　待查明事实或待解除阻塞项')
    r.blockers.forEach((v, i) => p(i + 1 + '. ' + v))
    h('第三条　重启审议前提条件')
    p(
      r.missingQuestions?.length
        ? '建议优先明确以下关键问题后重启审议：' + r.missingQuestions.join('；')
        : '补齐上述信息并提交可核实证据，复核阻塞项后，引用本次会议编号另行提呈。',
    )
  }
  h('第三部分　委员长决定文件', 2)
  const seal = db.vault.open(id, 'CLOSED')
  h('会前主观预判揭封对照')
  table([
    ['会前主观预判', seal],
    [
      '议事委员会决议',
      r.result === 'ADOPTED'
        ? r.draft.items
            .filter((x) => r.accepted.includes(x.id))
            .map((x) => x.content)
            .join('；')
        : r.blockers.join('；'),
    ],
    [
      '偏差简评',
      r.result === 'DEFERRED'
        ? '现有证据不足以支持执行，应对照阻塞项复核原有预期。'
        : '初稿经 ' +
          r.draft.diff.length +
          ' 项修改。请对照新增条件“' +
          r.draft.prerequisites +
          '”与 ' +
          minority.length +
          ' 条保留意见复核会前预期，避免将直觉视作验证结果。',
    ],
  ])
  h('最终决定正文')
  p('本人决定' + personalize(label[a.choice], i) + '。')
  p('执行指令与裁决说明：' + (a.details || '未附补充说明。'))
  const signature = opts.signature || user(i)
  blocks.push({ footer: true, value: '决定人：' + signature + '　　生效及归档日期：' + date })
  if (opts.review) {
    h('附表　事后六维复盘评估表')
    table(
      (['决策质量', '预测准确度', '执行质量', '实际结果', '环境变化', '可迁移教训'] as const).map(
        (k) => [k, s.review?.[k] ?? ''],
      ),
    )
  }
  const data = {
    ...opts,
    html: undefined,
    md: undefined,
    heading: prefs.heading,
    number,
    date,
    tier: s.tier,
    stamp,
    mode: s.useMock ? '模拟会议' : '正式会议',
    title: s.title ?? s.facts.split('\n')[0],
    facts: s.facts,
    constraints: s.values,
    resolution: r.result === 'ADOPTED' ? r.draft.body : r.blockers.join('；'),
    decision: personalize(label[a.choice], i) + ' ' + (a.details ?? ''),
    signature,
    user: user(i),
    moderator: i.moderatorTitle,
    researcher: i.researcherTitle,
    group: i.groupTitle,
    member: i.memberRoleTitle,
    adopted: r.result === 'ADOPTED',
    deferred: r.result === 'DEFERRED',
    blocks,
    evidence: s.evidence.map((x) => ({
      id: x.evidence_id,
      source: x.source,
      excerpt: x.originalExcerpt,
      limitations: x.limitations,
    })),
    risks: s.flags,
    advisors: s.active.map((k) => ({
      name: name(k),
      alias: aliases[k],
      model: opts.cost ? log.findLast((x) => x.alias === aliases[k] && x.kind === 'BALLOT')?.model : '',
    })),
  }
  return {
    number,
    html: render(opts.html || builtin('html'), 'html', data, true),
    markdown: render(opts.md || builtin('md'), 'md', data),
  }
}
