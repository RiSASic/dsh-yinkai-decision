import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { evidence, type Session } from './types.js'
export type Source = { source: string; originalExcerpt: string }
export type Research = (query: string, signal: AbortSignal) => Promise<Source[]>
export class EvidenceStore {
  constructor(readonly dir: string) {}
  attach(s: Session, item: Session['evidence'][number]) {
    s.evidence.push(evidence.parse(item))
  }
  add(s: Session, item: Source & { limitations: string }) {
    if (!s.evidence.some((e) => e.source === item.source && e.originalExcerpt === item.originalExcerpt))
      s.evidence.push(
        evidence.parse({
          ...item,
          evidence_id:
            'E-' +
            String(s.evidence.filter((v) => v.evidence_id.startsWith('E-')).length + 1).padStart(2, '0'),
        }),
      )
  }
  history(query: string): Source[] {
    const path = join(this.dir, 'decisions.jsonl')
    if (!existsSync(path)) return []
    const words = query.toLowerCase().match(/[a-z0-9]+|[\u4e00-\u9fff]{2}/g) ?? []
    return readFileSync(path, 'utf8')
      .split('\n')
      .reverse()
      .filter(Boolean)
      .filter((line) => {
        try {
          return !JSON.parse(line).useMock
        } catch {
          return false
        }
      })
      .map((line) => ({ line, score: words.filter((w) => line.toLowerCase().includes(w)).length }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ line }) => ({ source: 'decisions.jsonl', originalExcerpt: line.slice(0, 1200) }))
  }
}
