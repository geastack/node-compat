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
{
  using db = new DatabaseSync('disposed.db')
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE t(a); INSERT INTO t VALUES (1)')
  using s = db.prepare('SELECT * FROM t')
  show('in', s.all())
}
const db = new DatabaseSync('disposed.db')
show('again', db.prepare('SELECT * FROM t').all())
db[Symbol.dispose]()
db[Symbol.dispose]()
show('open', db.isOpen)
const s = new DatabaseSync(':memory:').prepare('SELECT 1 v')
show('orphan db', s.get())
s[Symbol.dispose]()
s[Symbol.dispose]()
fails('disposed', () => s.get())
for (let i = 0; i < 2000; i++) {
  const d = new DatabaseSync('disposed.db')
  d.function('f', () => (d.isOpen ? 1 : 0))
  d.setAuthorizer(() => (d.isOpen ? 0 : 0))
  d.prepare('SELECT f()').get()
}
show('cycles', 1)
const wal = new DatabaseSync('wal.db')
wal.exec('PRAGMA journal_mode=WAL; CREATE TABLE t(a); INSERT INTO t VALUES (1)')
