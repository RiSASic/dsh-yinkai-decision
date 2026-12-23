import { seats, type Seat } from './methodology.js'
import type { Tier, Charter, Session, Draft, Ballot } from './types.js'
export function select(t: Tier, more: Seat[] = []): Seat[] {
  const base = seats.slice(0, 2)
  if (t === 'L3') return [...seats]
  if (t === 'L1') return base
  const chosen = [...new Set(more.filter((s) => seats.slice(2).includes(s)))]
  if (chosen.length !== 2) throw Error('L2 须另选两席')
  return base.concat(chosen)
}
export function thresholds(n: number) {
  if (!Number.isInteger(n) || n < 1) throw Error('无效编排人数')
  const total = n + 1
  return {
    total,
    quorum: Math.ceil((n * 2) / 3),
    pass: Math.floor(total / 2) + 1,
    override: Math.min(n, Math.ceil((total * 2) / 3)),
  }
}
export function schedule(t: Tier, more: string[], r?: Session['roster']) {
  if (!r) return select(t, more)
  const keys = Object.keys(r).filter((k) => r[k].enabled)
  const required = keys.filter((k) => r[k].required)
  for (const prop of ['review', 'propose'] as const)
    if (!required.some((k) => r[k][prop])) required.push(keys.find((k) => r[k][prop])!)
  const ordered = [...new Set([...required, ...more.filter((k) => keys.includes(k)), ...keys])]
  return ordered.slice(0, Math.max(required.length, t === 'L1' ? 2 : t === 'L2' ? 4 : keys.length))
}
export function reviewers(s: Pick<Session, 'active' | 'roster'>) {
  return s.roster ? s.active.filter((k) => s.roster![k]?.review) : ['rules_bottomline']
}
export function validDraft(d: Draft) {
  const seen = new Set<string>()
  if ((d.type === 'SINGLE') !== (d.items.length === 1)) return false
  for (const i of d.items) {
    if (seen.has(i.id) || i.dependsOn.some((k) => d.type !== 'CONDITIONAL' || !seen.has(k))) return false
    seen.add(i.id)
  }
  return d.type !== 'CONDITIONAL' || d.items.some((i) => i.dependsOn.length)
}
export function validVote(d: Draft, b: Ballot) {
  return b.choice === 'APPROVE'
    ? b.ids.length > 0 &&
        new Set(b.ids).size === b.ids.length &&
        b.ids.every((k) => d.items.some((i) => i.id === k))
    : !b.ids.length
}
export function budget(c: Charter, s: Pick<Session, 'tier' | 'tokens' | 'elapsed'>) {
  return Math.max(
    s.tokens / c.tokenBudgetByTier[s.tier],
    s.elapsed / 1000 / c.wallTimeBudgetSecByTier[s.tier],
  )
}
export function override(c: Charter, t: Tier, yes: number, n = c.tiers[t].total - 1) {
  return (t !== 'L1' || c.allowL1Override) && yes >= thresholds(n).override && yes <= n
}
export function tally(
  c: Charter,
  s: Pick<
    Session,
    'tier' | 'active' | 'draft' | 'ballots' | 'chair' | 'flags' | 'roster' | 'scheduledAiCount'
  >,
) {
  const { draft: d, active, tier: t, ballots, chair } = s
  const r = thresholds(s.scheduledAiCount ?? active.length)
  if (
    !d ||
    !validDraft(d) ||
    active.length !== r.total - 1 ||
    new Set(active).size !== active.length ||
    !reviewers(s).length ||
    (s.roster && active.some((k) => !s.roster![k]?.enabled))
  )
    throw Error('议案或席位无效')
  const present = active.flatMap((k) => {
    const b = ballots[k]
    return b && validVote(d, b) ? [b] : []
  })
  const missingRules = !reviewers(s).every(
    (k) => active.includes(k) && ballots[k] && validVote(d, ballots[k]!),
  )
  const blockers = s.flags
    .filter((f) => c.blocking.some((v) => v === f.level))
    .map((f) => f.level + ' ' + f.reason)
  if (missingRules) blockers.unshift('红旗复核席缺席')
  if (present.length < r.quorum) blockers.push('未达法定人数')
  if (chair && !validVote(d, chair)) throw Error('委员长票单无效')
  const votes = [...present, ...(chair ? [chair] : [])].filter((v) => v.choice === 'APPROVE')
  const rounds: Record<string, number>[] = []
  let pool = d.items.map((i) => i.id)
  const accepted: string[] = []
  const exclusive = d.type === 'MUTUALLY_EXCLUSIVE'
  while (pool.length) {
    const counts = Object.fromEntries(
      pool.map((k) => [
        k,
        votes.filter((v) =>
          exclusive ? v.ids.find((id) => pool.includes(id)) === k : v.ids.includes(k),
        ).length,
      ]),
    )
    rounds.push(counts)
    for (const i of d.items)
      if (counts[i.id] >= r.pass && i.dependsOn.every((k) => accepted.includes(k))) accepted.push(i.id)
    if (!exclusive || accepted.length || pool.length <= 2) break
    const min = Math.min(...Object.values(counts))
    const last = pool.filter((k) => counts[k] === min)
    if (last.length !== 1) {
      blockers.push('末位并列，无法唯一淘汰')
      break
    }
    pool = pool.filter((k) => k !== last[0])
  }
  if (!accepted.length) blockers.push('未达固定多数或依赖未满足')
  return { missingRules, present: present.length, rounds, accepted, blockers, passed: !blockers.length }
}
