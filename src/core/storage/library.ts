import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { renameSync, existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { text, type Session } from '../types.js'
import type { SQLiteStore } from './sqlite-store.js'
import { archive } from './exporter.js'
export const snippet = z.object({
  id: z.uuid().optional(),
  title: text.max(100),
  targetField: z.enum(['facts', 'constraints', 'both']),
  group: z.string().max(100),
  content: text.max(8000),
  autoAttach: z.boolean(),
})
export const metadata = z.object({
  title: text.max(160),
  categoryId: text,
  tags: z.array(text.max(60)).max(40),
  executionStatus: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED']),
  executionNotes: z.string().max(10000),
})
export class Library {
  constructor(
    private db: DatabaseSync,
    private store: SQLiteStore,
  ) {
    this.transaction(() => {
      const cols = db.prepare('PRAGMA table_info(sessions)').all()
      for (const [k, d] of Object.entries({
        category_id: "TEXT DEFAULT 'none'",
        tags_json: "TEXT DEFAULT '[]'",
        execution_status: "TEXT DEFAULT 'PENDING'",
        execution_notes: "TEXT DEFAULT ''",
      }))
        if (!cols.some((c) => c.name === k)) db.exec('ALTER TABLE sessions ADD COLUMN ' + k + ' ' + d)
      const fresh = !db.prepare("SELECT name FROM sqlite_master WHERE name='context_snippets'").get()
      db.exec(`CREATE TABLE IF NOT EXISTS decision_categories(id TEXT PRIMARY KEY,name TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS context_snippets(id TEXT PRIMARY KEY,title TEXT,targetField TEXT,"group" TEXT,content TEXT,autoAttach INTEGER);
 CREATE TABLE IF NOT EXISTS document_numbers(id TEXT PRIMARY KEY,year TEXT,serial INTEGER,UNIQUE(year,serial));
 DROP TRIGGER IF EXISTS no_delete;
 CREATE TRIGGER no_delete BEFORE DELETE ON session_artifacts WHEN EXISTS (SELECT 1 FROM sessions WHERE session_id=OLD.session_id) BEGIN SELECT RAISE(ABORT,'append only');END;
 INSERT OR IGNORE INTO document_numbers SELECT id,year,row_number() OVER(PARTITION BY year ORDER BY firstId) FROM (SELECT session_id id,substr(created_at,1,4) year,min(artifact_id) firstId FROM session_artifacts WHERE kind='AUDIT_EVENT' AND json_extract(payload_json,'$.choice') IS NOT NULL GROUP BY session_id);`)
      if (fresh) {
        ;['未分类', '工作与项目', '技术与设备', '学业与成长', '财务与消费', '生活与个人'].forEach(
          (name, i) =>
            db
              .prepare('INSERT INTO decision_categories VALUES(?,?)')
              .run(i ? randomUUID() : 'none', name),
        )
        this.put({
          title: '我的个人基础条件',
          targetField: 'facts',
          group: '示例',
          content: '请补充可用设备、每周空闲时间与已有经验。',
          autoAttach: false,
        })
        this.put({
          title: '常用预算与时间红线',
          targetField: 'constraints',
          group: '示例',
          content: '请填写单次预算上限、最晚完成时间与退出条件。',
          autoAttach: false,
        })
      }
    })
    this.recover()
  }
  transaction(fn: () => void) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      fn()
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  categories() {
    return this.db.prepare('SELECT * FROM decision_categories ORDER BY rowid').all() as {
      id: string
      name: string
    }[]
  }
  category(id?: string, name?: string) {
    if (id === 'none') throw Error('保留分类')
    const ids: string[] = []
    this.transaction(() => {
      if (!id)
        this.db
          .prepare('INSERT INTO decision_categories VALUES(?,?)')
          .run(randomUUID(), text.max(60).parse(name))
      else if (name !== undefined)
        this.db
          .prepare('UPDATE decision_categories SET name=? WHERE id=?')
          .run(text.max(60).parse(name), id)
      else {
        this.db.prepare('DELETE FROM decision_categories WHERE id=?').run(id)
        for (const row of this.db
          .prepare('SELECT session_id FROM sessions WHERE category_id=?')
          .all(id)) {
          const key = String(row.session_id)
          ids.push(key)
          this.db
            .prepare(
              "UPDATE sessions SET category_id='none',snapshot=json_set(snapshot,'$.categoryId','none','$.version',version+1),version=version+1 WHERE session_id=?",
            )
            .run(key)
        }
      }
    })
    for (const k of ids) archive(this.store, this.store.get(k))
    return this.categories()
  }
  list() {
    return this.db
      .prepare('SELECT * FROM context_snippets ORDER BY rowid')
      .all()
      .map((x) => ({ ...x, autoAttach: !!x.autoAttach }))
  }
  private put(v: z.infer<typeof snippet>) {
    this.db
      .prepare('INSERT OR REPLACE INTO context_snippets VALUES(?,?,?,?,?,?)')
      .run(v.id ?? randomUUID(), v.title, v.targetField, v.group, v.content, Number(v.autoAttach))
  }
  snippets(items: unknown, remove?: string) {
    const values = z.array(snippet).max(300).parse(items)
    this.transaction(() => {
      if (remove) this.db.prepare('DELETE FROM context_snippets WHERE id=?').run(remove)
      for (const v of values) this.put(v)
    })
    return this.list()
  }
  closed(id: string) {
    const s = this.store.get(id)
    if (s.status !== 'CLOSED') throw Error('只能管理已结案记录')
    return s
  }
  edit(id: string, data: unknown) {
    const s = this.closed(id),
      v = metadata.parse(data)
    if (!this.categories().some((c) => c.id === v.categoryId)) throw Error('分类不存在')
    Object.assign(s, v)
    this.store.save(s, [{ kind: 'METADATA', payload: v }])
    archive(this.store, s)
  }
  predecessor(id: string) {
    const s = this.closed(id),
      n = this.store.documentMeta(id)
    return {
      id,
      number: n.year + '-' + n.serial,
      title: s.title ?? s.facts.slice(0, 80),
      category: this.categories().find((c) => c.id === (s.categoryId ?? 'none'))?.name,
      resolution: s.committeeResolution?.result,
      decision:
        s.committeeResolution?.result === 'ADOPTED'
          ? s.committeeResolution.draft.body
          : s.committeeResolution?.blockers,
      action: s.chairpersonFinalAction,
      status: s.executionStatus ?? 'PENDING',
      progress: s.executionNotes ?? '',
      lessons: s.review?.可迁移教训 ?? '',
    }
  }
  private recover() {
    const f = join(this.store.dir, 'decisions.jsonl'),
      pending = f + '.pending'
    if (!existsSync(pending)) return
    const id = z.uuid().parse(readFileSync(pending, 'utf8'))
    if (!this.db.prepare('SELECT 1 FROM sessions WHERE session_id=?').get(id)) {
      if (existsSync(f + '.next')) renameSync(f + '.next', f)
      const md = join(this.store.dir, id + '.md')
      if (existsSync(md)) unlinkSync(md)
    } else if (existsSync(f + '.next')) unlinkSync(f + '.next')
    unlinkSync(pending)
  }
  remove(id: string, confirm: string) {
    if (id !== confirm) throw Error('删除未确认')
    this.closed(z.uuid().parse(id))
    this.recover()
    const f = join(this.store.dir, 'decisions.jsonl')
    const rows = existsSync(f)
      ? readFileSync(f, 'utf8')
          .split('\n')
          .filter((l) => l && JSON.parse(l).id !== id)
      : []
    writeFileSync(f + '.pending', id, { mode: 0o600 })
    try {
      writeFileSync(f + '.next', rows.map((l) => l + '\n').join(''), { mode: 0o600 })
      this.transaction(() => {
        this.db.prepare('UPDATE document_numbers SET id=? WHERE id=?').run('retired-' + randomUUID(), id)
        for (const table of ['sessions', 'session_aliases', 'session_seals', 'session_artifacts'])
          this.db.prepare('DELETE FROM ' + table + ' WHERE session_id=?').run(id)
      })
    } finally {
      this.recover()
    }
  }
}
