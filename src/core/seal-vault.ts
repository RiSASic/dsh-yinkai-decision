import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, writeFileSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Stage } from './types.js'
export const sealSchema =
  'CREATE TABLE IF NOT EXISTS session_seals(session_id TEXT PRIMARY KEY,encrypted_payload BLOB,sealed_at TEXT,unsealed_at TEXT);'
export class SealAccessViolationError extends Error {}
export class SealVault {
  #key: Buffer
  constructor(
    private db: DatabaseSync,
    path: string,
  ) {
    if (!existsSync(path)) writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 })
    this.#key = readFileSync(path)
    if (this.#key.length !== 32) throw Error('封存密钥长度错误')
  }
  seal(id: string, value: string) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.#key, iv)
    cipher.setAAD(Buffer.from(id))
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    this.db
      .prepare('INSERT INTO session_seals VALUES(?,?,CURRENT_TIMESTAMP,NULL)')
      .run(id, Buffer.concat([iv, cipher.getAuthTag(), data]))
  }
  open(id: string, stage: Stage) {
    const row = this.db.prepare('SELECT stage FROM sessions WHERE session_id=?').get(id)
    if (!['AWAITING_CHAIRPERSON', 'CLOSED'].includes(stage) || row?.stage !== stage)
      throw new SealAccessViolationError()
    const b = Buffer.from(
      this.db.prepare('SELECT encrypted_payload FROM session_seals WHERE session_id=?').get(id)!
        .encrypted_payload as Uint8Array,
    )
    const cipher = createDecipheriv('aes-256-gcm', this.#key, b.subarray(0, 12))
    cipher.setAAD(Buffer.from(id))
    cipher.setAuthTag(b.subarray(12, 28))
    const value = Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString()
    this.db
      .prepare(
        'UPDATE session_seals SET unsealed_at=COALESCE(unsealed_at,CURRENT_TIMESTAMP) WHERE session_id=?',
      )
      .run(id)
    return value
  }
}

// Staging must never run the session recovery scan in a second process.
export function prepareSeal(dir: string, value: string) {
  if (!value.trim()) throw Error('封存内容为空')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'sessions.sqlite'))
  try {
    db.exec('PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;' + sealSchema)
    const id = randomUUID()
    new SealVault(db, join(dir, 'seal.key')).seal(id, value)
    return 'seal-ref:' + id
  } finally {
    db.close()
  }
}
