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
db.exec("CREATE TABLE t(a INTEGER, b TEXT); INSERT INTO t VALUES (1,'x'),(2,'y'),(3,NULL)")
const s = db.prepare('SELECT * FROM t')
const it = s.iterate()
show('next', it.next().value)
show('next', it.next().done)
show('ret', it.return().value)
show('after', it.next().done)
for (const r of s.iterate()) {
  const row = r as { a: number; b: string | null }
  if (row.a === 2) break
  show('row', row.a)
}
show('spread', [...s.iterate()].length)
const a = s.iterate()
a.next()
const b = s.iterate()
fails('invalidated', () => a.next())
show('b', b.next().value.a)
show('a.return', a.return().done)
show('b restarts', b.next().value.a)
s.setReturnArrays(true)
show('b arrays', b.next().value)
show('b rest', [...b].length)
show('empty', db.prepare('SELECT 1 WHERE 0').iterate().next().done)
fails('bind in iterate', () => db.prepare('SELECT ?').iterate(Symbol('x')))
const o = db.prepare('SELECT 9007199254740993 UNION SELECT 1 ORDER BY 1 DESC').iterate()
fails('oor', () => o.next().done)
fails('oor after', () => o.next().done)
const t = s.iterate()
t.next()
s.close()
fails('fin', () => t.next())
fails('fin', () => t.return())
interface R {
  a: number
  b: string | null
}
const rows = db.prepare('SELECT * FROM t').all() as R[]
show('typed', rows.map((r) => r.a * 2 + (r.b ?? 'nil')).join())
const l = db.limits
show('limits', Object.keys(l))
show('same', db.limits === l)
show('limit', l.attach)
l.attach = 3
show('limit', l.attach)
fails('limit', () => {
  l.attach = -1
})
fails('limit', () => {
  l.attach = 1.5
})
fails('limit', () => {
  l.attach = 'x'
})
l.attach = Infinity
show('limit', l.attach)
l.sqlLength = 10
fails('toolong', () => db.exec('SELECT 1, 2, 3, 4, 5'))
l.sqlLength = Infinity
db.close()
fails('limit closed', () => l.attach)
fails('limit closed', () => {
  l.attach = 1
})
db.open()
show('kept', db.limits.column)
const lim = new DatabaseSync(':memory:', { limits: { column: 5, variableNumber: 2 } })
show('lim', lim.limits.column)
fails('vars', () => lim.prepare('SELECT ?,?,?'))
