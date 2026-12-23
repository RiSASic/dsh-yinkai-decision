import { Library } from './library.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { assign, type Aliases } from '../alias-vault.js'
import { SealVault, sealSchema } from '../seal-vault.js'
import type { Session, Artifact } from '../types.js'
const json = JSON.stringify
export class SQLiteStore {
  #db: DatabaseSync
  readonly library: Library
  readonly vault: SealVault
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const db = (this.#db = new DatabaseSync(join(dir, 'sessions.sqlite')))
    db.exec(`PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS sessions(session_id TEXT PRIMARY KEY,version INTEGER,stage TEXT,status TEXT,run_mode TEXT,tier TEXT,active_seats_json TEXT,pause_requested INTEGER,pause_kind TEXT,remand_count INTEGER,inquiry_rounds INTEGER,research_supplements INTEGER,token_used INTEGER,cost_usd_est REAL,committee_resolution_json TEXT,chairperson_final_action_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,snapshot TEXT);
 ${sealSchema}
 CREATE TABLE IF NOT EXISTS session_aliases(session_id TEXT,alias_id TEXT,actor_type TEXT,real_seat_id TEXT,PRIMARY KEY(session_id,alias_id),UNIQUE(session_id,real_seat_id));
 CREATE TABLE IF NOT EXISTS session_artifacts(artifact_id INTEGER PRIMARY KEY,session_id TEXT,stage TEXT,round INTEGER,kind TEXT,author_alias TEXT,actual_model_id TEXT,payload_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS history ON session_artifacts(session_id);
 CREATE TRIGGER IF NOT EXISTS immutable BEFORE UPDATE ON sessions WHEN OLD.committee_resolution_json IS NOT NULL AND (NEW.committee_resolution_json IS NOT OLD.committee_resolution_json OR json_extract(NEW.snapshot,'$.committeeResolution') IS NOT json_extract(OLD.snapshot,'$.committeeResolution')) BEGIN SELECT RAISE(ABORT,'locked resolution');END;
 CREATE TRIGGER IF NOT EXISTS no_edit BEFORE UPDATE ON session_artifacts BEGIN SELECT RAISE(ABORT,'append only');END;
 CREATE TRIGGER IF NOT EXISTS no_delete BEFORE DELETE ON session_artifacts BEGIN SELECT RAISE(ABORT,'append only');END;`)
    this.library = new Library(db, this)
    this.vault = new SealVault(db, join(dir, 'seal.key'))
    for (const row of db.prepare("SELECT snapshot FROM sessions WHERE status='RUNNING'").all()) {
      const s: Session = JSON.parse(String(row.snapshot))
      s.status = 'PAUSED_BY_HUMAN'
      delete s.pause
      this.save(s, [{ kind: 'RECOVERY_AUDIT', payload: '重启后挂起' }])
    }
  }
  private tx(fn: () => void) {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      fn()
      this.#db.exec('COMMIT')
    } catch (e) {
      this.#db.exec('ROLLBACK')
      throw e
    }
  }
  create(s: Session, seal: string) {
    this.tx(() => {
      this.#db.prepare('INSERT INTO sessions(session_id,version) VALUES(?,0)').run(s.id)
      if (seal.startsWith('seal-ref:')) {
        if (
          seal !== 'seal-ref:' + s.id ||
          !this.#db
            .prepare('SELECT 1 FROM session_seals WHERE session_id=? AND unsealed_at IS NULL')
            .get(s.id)
        )
          throw Error('封存引用无效')
      } else this.vault.seal(s.id, seal)
      for (const [actor, alias] of Object.entries(assign(s.roster ? Object.keys(s.roster) : undefined)))
        this.#db
          .prepare('INSERT INTO session_aliases VALUES(?,?,?,?)')
          .run(s.id, alias, actor === 'chairperson' ? 'CHAIRPERSON' : 'AI_MEMBER', actor)
      this.write(s, [{ kind: 'AUDIT_EVENT', payload: '三栏提呈' }])
    })
  }
  listSessions() {
    return this.#db
      .prepare('SELECT snapshot,updated_at FROM sessions ORDER BY updated_at DESC,rowid DESC')
      .all()
      .map((row) => {
        const s: Session = JSON.parse(String(row.snapshot))
        return {
          sessionId: s.id,
          title: s.title ?? s.facts.split('\n')[0].slice(0, 80),
          tier: s.tier,
          stage: s.stage,
          status: s.status,
          tokens: s.tokens,
          cost: s.cost,
          result: s.committeeResolution?.result,
          useMock: !!s.useMock,
          updatedAt: String(row.updated_at).replace(' ', 'T') + 'Z',
        }
      })
  }
  get(id: string): Session {
    const row = this.#db.prepare('SELECT snapshot,version FROM sessions WHERE session_id=?').get(id)
    if (!row) throw Error('会话不存在')
    return { ...JSON.parse(String(row.snapshot)), version: Number(row.version) }
  }
  aliases(id: string): Aliases {
    return Object.fromEntries(
      this.#db
        .prepare('SELECT * FROM session_aliases WHERE session_id=?')
        .all(id)
        .map((r) => [r.real_seat_id, r.alias_id]),
    ) as Aliases
  }
  documentMeta(id: string) {
    const row = this.#db
      .prepare('SELECT created_at,updated_at FROM sessions WHERE session_id=?')
      .get(id)!
    const closed = this.#db
      .prepare(
        `SELECT artifact_id,created_at FROM session_artifacts WHERE session_id=? AND kind='AUDIT_EVENT' AND json_extract(payload_json,'$.choice') IS NOT NULL ORDER BY artifact_id LIMIT 1`,
      )
      .get(id)
    const at = String(closed?.created_at ?? row.updated_at)
    const year = at.slice(0, 4)
    const n = this.#db.prepare('SELECT serial n FROM document_numbers WHERE id=?').get(id)!
    return {
      opened: String(row.created_at),
      closed: at,
      year,
      serial: String(n?.n ?? 0).padStart(3, '0'),
    }
  }
  history(id: string) {
    return this.#db
      .prepare('SELECT * FROM session_artifacts WHERE session_id=? ORDER BY artifact_id')
      .all(id)
      .map((r) => ({
        ...r,
        stage: String(r.stage),
        artifactId: Number(r.artifact_id),
        kind: String(r.kind),
        alias: String(r.author_alias ?? ''),
        model: String(r.actual_model_id ?? ''),
        payload: JSON.parse(String(r.payload_json)),
        payload_json: undefined,
      }))
  }
  save(s: Session, art: Artifact[] = []) {
    this.tx(() => this.write(s, art))
  }
  private write(s: Session, art: Artifact[]) {
    const old = this.#db.prepare('SELECT stage FROM sessions WHERE session_id=?').get(s.id)
    const { changes } = this.#db
      .prepare(
        `UPDATE sessions SET version=?,stage=?,status=?,run_mode=?,tier=?,active_seats_json=?,pause_requested=?,pause_kind=?,remand_count=?,inquiry_rounds=?,research_supplements=?,token_used=?,cost_usd_est=?,committee_resolution_json=?,chairperson_final_action_json=?,updated_at=CURRENT_TIMESTAMP,snapshot=? WHERE session_id=? AND version=?`,
      )
      .run(
        s.version + 1,
        s.stage,
        s.status,
        s.runMode,
        s.tier,
        json(s.active),
        Number(!!s.pause),
        s.pause ?? null,
        s.remand,
        s.inquiry,
        s.supplements,
        s.tokens,
        s.cost,
        s.committeeResolution ? json(s.committeeResolution) : null,
        s.chairpersonFinalAction ? json(s.chairpersonFinalAction) : null,
        json({ ...s, version: s.version + 1 }),
        s.id,
        s.version,
      )
    if (!changes) throw Error('VERSION_CONFLICT')
    if (old?.stage !== s.stage) art = [...art, { kind: 'STAGE', payload: s.stage }]
    for (const a of art)
      this.#db
        .prepare(
          'INSERT INTO session_artifacts(session_id,stage,round,kind,author_alias,actual_model_id,payload_json) VALUES(?,?,?,?,?,?,?)',
        )
        .run(
          s.id,
          old?.stage ?? s.stage,
          s.inquiry + 1,
          a.kind,
          a.alias ?? null,
          a.model ?? null,
          json(a.payload),
        )
    this.#db
      .prepare(
        'UPDATE sessions SET category_id=?,tags_json=?,execution_status=?,execution_notes=? WHERE session_id=?',
      )
      .run(
        s.categoryId ?? 'none',
        json(s.tags ?? []),
        s.executionStatus ?? 'PENDING',
        s.executionNotes ?? '',
        s.id,
      )
    if (s.status === 'CLOSED')
      this.#db
        .prepare(
          "INSERT OR IGNORE INTO document_numbers SELECT ?,strftime('%Y','now'),coalesce(max(serial),0)+1 FROM document_numbers WHERE year=strftime('%Y','now')",
        )
        .run(s.id)
    s.version++
  }
  close() {
    this.#db.close()
  }
}
