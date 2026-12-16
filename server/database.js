import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import pg from 'pg'

const schema = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, recovery TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS records (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, collection, id));
CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, checklist TEXT NOT NULL, itinerary TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trip_members (group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL, PRIMARY KEY (group_id, user_id));
CREATE TABLE IF NOT EXISTS trip_messages (id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS group_expenses (id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS location_sharing_sessions (group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, PRIMARY KEY (group_id,user_id));
CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, action TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS operations (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, PRIMARY KEY (user_id,id));
`

export async function openDatabase({ databaseUrl=process.env.DATABASE_URL, sqlitePath=process.env.SQLITE_PATH || 'data/roadgpt.sqlite' } = {}) {
  if (databaseUrl) {
    const pool=new pg.Pool({connectionString:databaseUrl})
    await pool.query('CREATE EXTENSION IF NOT EXISTS postgis')
    await pool.query(schema)
    const wrap = client => async (sql, ...args) => {
      let position=0
      return client.query(sql.replaceAll('?',() => '$'+ ++position),args)
    }
    return {
      query:wrap(pool),close:() => pool.end(),
      async transaction(work) {
        const client=await pool.connect()
        try {
          await client.query('BEGIN')
          const result=await work(wrap(client))
          await client.query('COMMIT')
          return result
        } catch (error) {
          await client.query('ROLLBACK')
          throw error
        } finally {client.release()}
      }
    }
  }
  if (sqlitePath !== ':memory:') mkdirSync(dirname(sqlitePath),{recursive:true})
  const db=new DatabaseSync(sqlitePath)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'+schema)
  const query=async (sql,...args) => {
    const statement=db.prepare(sql)
    if (/^\s*(SELECT|WITH)\b/i.test(sql)) return {rows:statement.all(...args)}
    return {rowCount:statement.run(...args).changes,rows:[]}
  }
  let queue=Promise.resolve()
  function serialize(work) {
    const result=queue.then(work)
    queue=result.catch(() => {})
    return result
  }
  return {query:(...args) => serialize(() => query(...args)),close:() => db.close(),transaction:work => serialize(async () => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result=await work(query)
      db.exec('COMMIT')
      return result
    } catch (error) {db.exec('ROLLBACK');throw error}
  })}
}
