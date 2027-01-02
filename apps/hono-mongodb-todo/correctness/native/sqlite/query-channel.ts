import { channel, subscribe, unsubscribe } from 'node:diagnostics_channel'
import { DatabaseSync, StatementSync, Database, Statement, Session, constants } from 'node:sqlite'
function show(label: string, value: any): void {
  console.log(label, value)
}
function fails(label: string, body: () => any): void {
  try {
    const r = body()
    console.log(label, 'ok', r)
  } catch (e) {
    const x: any = e
    console.log(label, '|', x.name, '|', x.message, '|', x.code, x.errcode, x.errstr)
  }
}
const db = new DatabaseSync(':memory:')
const log: any[] = []
const onQuery = (m: any): void => {
  log.push([m.sql, m.database === db, typeof m.duration])
}
db.exec('CREATE TABLE t(a)')
subscribe('sqlite.db.query', onQuery)
db.exec('INSERT INTO t VALUES (1); INSERT INTO t VALUES (2)')
const s = db.prepare('SELECT * FROM t WHERE a > ?')
s.all(0)
s.get(1)
s.run(5)
for (const _ of s.iterate(0)) break
db.createTagStore().all`SELECT ${'x'} v`
show('log', log)
show('proto', log.length)
unsubscribe('sqlite.db.query', onQuery)
db.exec('SELECT 1')
show('after', log.length)
subscribe('sqlite.db.query', () => {
  throw new Error('sub')
})
show('has', channel('sqlite.db.query').hasSubscribers)
