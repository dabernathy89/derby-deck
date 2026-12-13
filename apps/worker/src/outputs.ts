import { DurableObject } from 'cloudflare:workers'
import { volunteerLimit, type AccessRole, type DisplayAssignment, type DisplayFrame, type DisplayInfo, type ScreenState, type FamilyPage, type FamilyRow, type PublicationInfo, type VolunteerGrant } from '@derby-deck/domain'

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const pairingLifetime = 15 * 60_000
const connectionLifetime = 9_000
const fail = (status: number, error: string) => ({ ok:false as const, status, error })
const success = <T>(value: T) => ({ ok:true as const, value })
interface DisplayRecord extends Record<string, string | number | null> {
  id:string; name:string | null; code:string | null; assignment:string | null; assignmentVersion:number
  revision:number; lastSeen:number; updatedAt:number | null; metadata:string | null
}
interface PublicationRecord extends Record<string,string|number|null> {
  raceId:string; version:number; publishedAt:number|null; fields:string|null; sourceRevision:string|null; eventName:string|null; raceName:string|null
}
type PublicationStatus = Omit<PublicationInfo,'url'>
function publicationInfo(row?:PublicationRecord): PublicationStatus {
  return {version:row?.version ?? 0,publishedAt:row?.publishedAt ?? null,fields:row?.fields ? JSON.parse(row.fields) : null,
    sourceRevision:row?.sourceRevision ?? null}
}
function info(row: DisplayRecord): DisplayInfo {
  return { id:row.id, name:row.name!, assignment:row.assignment ? JSON.parse(row.assignment) : null,
    assignmentVersion:row.assignmentVersion, revision:row.revision, lastSeen:row.lastSeen, connected:Date.now() - row.lastSeen < connectionLifetime }
}
async function digest(secret: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

export class EventOutputs extends DurableObject<unknown> {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env)
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS displays (
        id TEXT PRIMARY KEY, secret TEXT NOT NULL UNIQUE, code TEXT UNIQUE, created INTEGER NOT NULL,
        lastSeen INTEGER NOT NULL, name TEXT, assignment TEXT, assignmentVersion INTEGER NOT NULL DEFAULT 0,
        revision INTEGER NOT NULL DEFAULT -1, updatedAt INTEGER, metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS display_rows (
        displayId TEXT NOT NULL, position INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(displayId,position)
      );
      CREATE TABLE IF NOT EXISTS publications (
        raceId TEXT PRIMARY KEY, version INTEGER NOT NULL, publishedAt INTEGER, fields TEXT, sourceRevision TEXT,
        eventName TEXT, raceName TEXT
      );
      CREATE TABLE IF NOT EXISTS family_rows (
        raceId TEXT NOT NULL, position INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(raceId,position)
      );
      CREATE TABLE IF NOT EXISTS volunteers (
        email TEXT PRIMARY KEY, role TEXT NOT NULL, addedBy TEXT NOT NULL, addedAt INTEGER NOT NULL
      );
    `)
  }
  /** Emails are normalized by the caller. The Worker checks that only the event's creator changes this list. */
  listVolunteers() {
    return success(this.ctx.storage.sql.exec<VolunteerGrant & Record<string,string|number>>(
      'SELECT email,role,addedBy,addedAt FROM volunteers ORDER BY email').toArray().map(row => ({...row})))
  }
  volunteerRole(email: string) {
    const row = this.ctx.storage.sql.exec<{role:string}>('SELECT role FROM volunteers WHERE email = ?', email).toArray()[0]
    return success(row?.role === 'operator' || row?.role === 'viewer' ? row.role as AccessRole : null)
  }
  saveVolunteer(email: string, role: AccessRole, addedBy: string) {
    const sql = this.ctx.storage.sql
    return this.ctx.storage.transactionSync(() => {
      const existing = sql.exec('SELECT email FROM volunteers WHERE email = ?', email).toArray().length
      if (!existing && sql.exec<{count:number}>('SELECT COUNT(*) AS count FROM volunteers').one().count >= volunteerLimit) {
        return fail(409, `An event can have up to ${volunteerLimit} volunteers. Remove someone before adding another.`)
      }
      sql.exec(`INSERT INTO volunteers(email,role,addedBy,addedAt) VALUES (?,?,?,?)
        ON CONFLICT(email) DO UPDATE SET role=excluded.role`, email, role, addedBy, Date.now())
      return this.listVolunteers()
    })
  }
  removeVolunteer(email: string) {
    this.ctx.storage.sql.exec('DELETE FROM volunteers WHERE email = ?', email)
    return this.listVolunteers()
  }
  publicationStatus(raceId: string) {
    const row = this.ctx.storage.sql.exec<PublicationRecord>('SELECT * FROM publications WHERE raceId = ?',raceId).toArray()[0]
    return success(publicationInfo(row))
  }
  publish(raceId:string, version:number, sourceRevision:string, page:FamilyPage) {
    const sql = this.ctx.storage.sql
    return this.ctx.storage.transactionSync(() => {
      if (this.publicationStatus(raceId).value.version !== version) return fail(409,'Published results changed. Refresh the preview and try again.')
      sql.exec(`INSERT INTO publications(raceId,version,publishedAt,fields,sourceRevision,eventName,raceName)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(raceId) DO UPDATE SET version=excluded.version,publishedAt=excluded.publishedAt,
        fields=excluded.fields,sourceRevision=excluded.sourceRevision,eventName=excluded.eventName,raceName=excluded.raceName`,
        raceId,version + 1,Date.now(),JSON.stringify(page.fields),sourceRevision,page.eventName,page.raceName)
      sql.exec('DELETE FROM family_rows WHERE raceId = ?',raceId)
      for (const [index,row] of page.rows.entries()) sql.exec('INSERT INTO family_rows VALUES (?,?,?)',raceId,index,JSON.stringify(row))
      return this.publicationStatus(raceId)
    })
  }
  withdraw(raceId:string, version:number) {
    const sql = this.ctx.storage.sql
    return this.ctx.storage.transactionSync(() => {
      const current = this.publicationStatus(raceId).value
      if (current.version !== version) return fail(409,'Published results changed. Review the current publication before withdrawing.')
      if (current.publishedAt === null) return success(current)
      sql.exec('DELETE FROM family_rows WHERE raceId = ?',raceId)
      sql.exec(`UPDATE publications SET version=version+1,publishedAt=NULL,sourceRevision=NULL,eventName=NULL,raceName=NULL WHERE raceId=?`,raceId)
      return this.publicationStatus(raceId)
    })
  }
  familyPage(raceId:string) {
    const sql = this.ctx.storage.sql
    const published = sql.exec<PublicationRecord>('SELECT * FROM publications WHERE raceId = ? AND publishedAt IS NOT NULL', raceId).toArray()[0]
    if (!published) return fail(404,'Results for this race are not published.')
    const rows:FamilyRow[] = sql.exec<{data:string}>('SELECT data FROM family_rows WHERE raceId = ? ORDER BY position',raceId).toArray().map(row => JSON.parse(row.data))
    return success({eventName:published.eventName!,raceName:published.raceName!,fields:JSON.parse(published.fields!),rows})
  }
  async openScreen() {
    const token = crypto.randomUUID() + crypto.randomUUID()
    const secret = await digest(token)
    const sql = this.ctx.storage.sql
    const now = Date.now()
    sql.exec('DELETE FROM displays WHERE name IS NULL AND lastSeen < ?', now - pairingLifetime)
    if (sql.exec<{ count:number }>('SELECT COUNT(*) AS count FROM displays WHERE name IS NULL').one().count >= 128) {
      return fail(429, 'Too many displays are waiting for pairing. Try again after an unused code expires.')
    }
    let code: string
    do { code = Array.from(crypto.getRandomValues(new Uint8Array(6)), n => alphabet[n % alphabet.length]).join('') }
    while (sql.exec('SELECT id FROM displays WHERE code = ?', code).toArray().length)
    sql.exec('INSERT INTO displays(id,secret,code,created,lastSeen) VALUES (?,?,?,?,?)', crypto.randomUUID(), secret, code, now, now)
    return success({ token, code })
  }
  listDisplays() {
    const rows = this.ctx.storage.sql.exec<DisplayRecord>('SELECT * FROM displays WHERE name IS NOT NULL ORDER BY name,id').toArray()
    return success(rows.map(info))
  }
  pairDisplay(code: string, name: string) {
    const rows = this.ctx.storage.sql.exec<DisplayRecord>(
      'UPDATE displays SET name = ?, code = NULL WHERE code = ? AND name IS NULL AND lastSeen > ? RETURNING *',
      name, code, Date.now() - pairingLifetime).toArray()
    return rows[0] ? success(info(rows[0])) : fail(404, 'That code was not found. Check the code on the event display.')
  }
  assignDisplay(id: string, version: number, assignment: DisplayAssignment) {
    const sql = this.ctx.storage.sql
    return this.ctx.storage.transactionSync(() => {
      const rows = sql.exec<DisplayRecord>(`UPDATE displays SET assignment = ?, assignmentVersion = assignmentVersion + 1,
        metadata = NULL, revision = -1, updatedAt = NULL WHERE id = ? AND name IS NOT NULL AND assignmentVersion = ? RETURNING *`,
        JSON.stringify(assignment), id, version).toArray()
      if (!rows[0]) return fail(409, 'The display assignment changed. Review it before saving.')
      sql.exec('DELETE FROM display_rows WHERE displayId = ?', id)
      return success(info(rows[0]))
    })
  }
  saveFrame(id: string, version: number, revision: number, frame: DisplayFrame) {
    const sql = this.ctx.storage.sql
    return this.ctx.storage.transactionSync(() => {
      const display = sql.exec<DisplayRecord>('SELECT * FROM displays WHERE id = ? AND name IS NOT NULL', id).toArray()[0]
      if (!display?.assignment || display.assignmentVersion !== version) return fail(409, 'The display assignment changed.')
      if (display.revision >= revision) return success(null)
      const { rows, ...metadata } = frame
      sql.exec('UPDATE displays SET metadata = ?, revision = ?, updatedAt = ? WHERE id = ?', JSON.stringify(metadata), revision, Date.now(), id)
      sql.exec('DELETE FROM display_rows WHERE displayId = ?', id)
      // Store each car separately so a roster with photos does not have to fit in one SQLite row.
      for (const [index, row] of rows.entries()) sql.exec('INSERT INTO display_rows VALUES (?,?,?)', id, index, JSON.stringify(row))
      return success(null)
    })
  }
  async screenState(token: string, since: string | null) {
    const secret = await digest(token)
    const sql = this.ctx.storage.sql
    const display = sql.exec<DisplayRecord>('SELECT * FROM displays WHERE secret = ?', secret).toArray()[0]
    if (!display || (!display.name && Date.now() - display.lastSeen > pairingLifetime)) return fail(401, 'This display code expired. Open a new code.')
    sql.exec('UPDATE displays SET lastSeen = ? WHERE id = ?', Date.now(), display.id)
    const version = [display.name ? 'paired' : 'waiting', display.assignmentVersion, display.revision].join('.')
    const state: ScreenState = { name:display.name, code:display.code, assignment:display.assignment ? JSON.parse(display.assignment) : null,
      version, updatedAt:display.updatedAt }
    if (version !== since) {
      state.frame = display.metadata ? {
        ...JSON.parse(display.metadata),
        rows: sql.exec<{data:string}>('SELECT data FROM display_rows WHERE displayId = ? ORDER BY position', display.id).toArray().map(row => JSON.parse(row.data)),
      } : null
    }
    return success(state)
  }
}
