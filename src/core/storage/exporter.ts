import { appendFileSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { stringify } from 'yaml'
import type { Session } from '../types.js'
import type { SQLiteStore } from './sqlite-store.js'
export function archive(store: SQLiteStore, s: Session) {
  if (s.status !== 'CLOSED') throw Error('未结案')
  const file = join(store.dir, 'decisions.jsonl'),
    md = join(store.dir, s.id + '.md')
  const record = {
    id: s.id,
    categoryId: s.categoryId ?? 'none',
    tags: s.tags ?? [],
    executionStatus: s.executionStatus ?? 'PENDING',
    executionNotes: s.executionNotes ?? '',
    version: s.version,
    title: s.title,
    useMock: s.useMock,
    minorityVerified: s.minorityVerified,
    hasReservation: Object.values(s.ballots).some((v) => v?.reservation),
    parent: s.parent,
    facts: s.facts,
    values: s.values,
    committeeResolution: s.committeeResolution,
    chairpersonFinalAction: s.chairpersonFinalAction,
    flags: s.flags,
    review: s.review,
  }
  const line = JSON.stringify(record)
  if (!existsSync(file) || !readFileSync(file, 'utf8').split('\n').includes(line))
    appendFileSync(file, line + '\n', { mode: 0o600 })
  const block = (data: unknown) => '\n~~~~yaml\n' + stringify(data).replace(/^~/gm, ' ~') + '~~~~\n'
  const dimensions = [
    '决策质量',
    '预测准确度',
    '执行质量',
    '实际结果',
    '环境变化',
    '可迁移教训',
  ] as const
  const process = store
    .history(s.id)
    .filter((a) =>
      ['AUDIT_EVENT', 'VETO_MOTION', 'FLAG_REVIEW'].includes(
        String((a as Record<string, unknown>).kind),
      ),
    )
  const body = [
    '# ' + (s.identity?.groupTitle ?? '顾问团') + '会议纪要 ' + s.id,
    s.title ?? '',
    '## 初稿',
    block({ 事实: s.facts, 约束: s.values }),
    '## 成熟方案与修改对照',
    block(s.draft ?? null),
    '## 红旗与票型',
    block({ flags: s.flags, ballots: s.ballots, chair: s.chair }),
    '## 计票与复核记录',
    block(process),
    '## 正式决议',
    block(s.committeeResolution),
    '## 现实执行',
    block(s.chairpersonFinalAction),
    '## 复盘',
    ...dimensions.map((k) => '- ' + k + '　' + (s.review?.[k] ?? '')),
  ].join('\n\n')
  writeFileSync(md + '.tmp', body, { mode: 0o600 })
  renameSync(md + '.tmp', md)
}
