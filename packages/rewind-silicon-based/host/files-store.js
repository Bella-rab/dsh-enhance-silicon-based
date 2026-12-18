import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const fileError = code => Object.assign(new Error(code), { code })

// Paths and content stay in the private store. Session ids never become filenames.
export function openStore(root, settings) {
  if (!isAbsolute(root)) throw fileError('files-unavailable')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  if (realpathSync(root) !== resolve(root)) throw fileError('files-unavailable')
  const path = join(root, 'files.sqlite')
  const existing = lstatSync(path, { throwIfNoEntry: false })
  if (existing && (!existing.isFile() || existing.nlink !== 1)) throw fileError('files-unavailable')
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA secure_delete = ON;
    PRAGMA auto_vacuum = FULL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS blobs (hash TEXT PRIMARY KEY, content BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS edits (
      id INTEGER PRIMARY KEY, session TEXT NOT NULL, seq INTEGER NOT NULL, point INTEGER NOT NULL,
      cwd TEXT NOT NULL, path TEXT NOT NULL, src TEXT, dst TEXT
    );
    CREATE INDEX IF NOT EXISTS bySession ON edits (session, seq);
    CREATE INDEX IF NOT EXISTS byPoint ON edits (session, point);
    CREATE TABLE IF NOT EXISTS gaps (session TEXT PRIMARY KEY, through INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS restoring (session TEXT PRIMARY KEY, cutoff INTEGER, plan TEXT NOT NULL, attempted INTEGER);
  `)
  const transaction = work => {
    db.exec('BEGIN IMMEDIATE')
    try {
      work()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const missing = (session, seq) => db.prepare(`INSERT INTO gaps VALUES (?,?)
    ON CONFLICT(session) DO UPDATE SET through = max(through, excluded.through)`).run(session, seq)
  const save = ({ session, seq, point, cwd, path, src, dst }) => {
    db.prepare('INSERT INTO edits (session,seq,point,cwd,path,src,dst) VALUES (?,?,?,?,?,?,?)')
      .run(session, seq, point, cwd, path, src, dst)
  }
  // A blob id is sha256:permissions. Two files with different modes can share their bytes.
  const collect = () => db.exec(`DELETE FROM blobs WHERE hash NOT IN (
    SELECT substr(src,1,64) FROM edits WHERE src IS NOT NULL
    UNION SELECT substr(dst,1,64) FROM edits WHERE dst IS NOT NULL
  )`)
  const limits = () => {
    const { maxCheckpoints = 100, maxBytes = 1024 ** 3 } = settings()
    // The journal references both ends of existing edits. Pin those rows until commit or rollback.
    const expire = ({ session, point, seq }) => {
      missing(session, seq)
      db.prepare('DELETE FROM edits WHERE session=? AND point=?').run(session, point)
    }
    for (const row of db.prepare(`SELECT * FROM (
      SELECT session, point, max(seq) AS seq, row_number() OVER (PARTITION BY session ORDER BY max(id) DESC) AS age
      FROM edits WHERE session NOT IN (SELECT session FROM restoring) GROUP BY session, point
    ) WHERE age > ?`).all(maxCheckpoints)) expire(row)
    collect()
    const total = db.prepare('SELECT sum(length(content)) AS size FROM blobs')
    const oldest = db.prepare(`SELECT session,point,max(seq) AS seq FROM edits
      WHERE session NOT IN (SELECT session FROM restoring) GROUP BY session,point ORDER BY max(id) LIMIT 1`)
    while (total.get().size > maxBytes) {
      const row = oldest.get()
      if (!row) break
      expire(row)
      collect()
    }
  }
  const pending = session => db.prepare('SELECT * FROM restoring WHERE session=?').get(session)
  const clear = session => db.prepare('DELETE FROM restoring WHERE session=?').run(session)
  const gap = session => db.prepare('SELECT through FROM gaps WHERE session=?').get(session)?.through ?? -1
  return {
    close: () => db.close(), missing, pending,
    record(row, before, after) {
      transaction(() => {
        for (const side of [before, after]) {
          if (side.key) db.prepare('INSERT OR IGNORE INTO blobs VALUES (?,?)').run(side.key.slice(0, 64), side.bytes)
        }
        save({ ...row, src: before.key, dst: after.key })
        limits()
      })
    },
    read(key) {
      if (key === null) return Buffer.alloc(0)
      const hash = key.slice(0, 64)
      const row = db.prepare('SELECT content FROM blobs WHERE hash=?').get(hash)
      if (!row || digest(row.content) !== hash) throw fileError('files-unavailable')
      return Buffer.from(row.content)
    },
    history(session, cutoff) {
      transaction(limits)
      return {
        incomplete: gap(session) > cutoff,
        rows: db.prepare('SELECT * FROM edits WHERE session=? AND seq>? ORDER BY id').all(session, cutoff),
      }
    },
    begin(session, cutoff, plan) {
      db.prepare('INSERT INTO restoring VALUES (?,?,?,0)').run(session, cutoff, JSON.stringify(plan))
    },
    attempting(session, count) {
      db.prepare('UPDATE restoring SET attempted=? WHERE session=?').run(count, session)
    },
    finish(session, inverse = []) {
      transaction(() => {
        for (const row of inverse) save(row)
        clear(session)
        limits()
      })
    },
    rewind(source, target, cutoff) {
      transaction(() => {
        const journal = pending(source)
        if (journal && journal.cutoff !== cutoff) throw fileError('files-stale')
        clear(source)
        db.prepare('DELETE FROM edits WHERE session=? AND seq>?').run(source, cutoff)
        db.prepare('UPDATE edits SET session=? WHERE session=?').run(target, source)
        const through = Math.min(gap(source), cutoff)
        db.prepare('DELETE FROM gaps WHERE session=?').run(source)
        if (through >= 0) missing(target, through)
        limits()
      })
    },
  }
}
