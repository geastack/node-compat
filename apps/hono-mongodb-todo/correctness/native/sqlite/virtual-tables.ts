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
const loose = (...v: any[]): any => v[0]
const any: any = new DatabaseSync(':memory:')
const col = [{ name: 'x', type: 'TEXT' }]
fails('name', () => any.createModule())
fails('opts', () => any.createModule('m', null))
fails('cols', () => any.createModule('m', { columns: 'bad', rows: () => [] }))
fails('cols', () => any.createModule('m', { columns: [], rows: () => [] }))
fails('rows', () => any.createModule('m', { columns: col, rows: 'bad' }))
fails('col', () => any.createModule('m', { columns: [1], rows: () => [] }))
fails('col name', () => any.createModule('m', { columns: [{ name: 1, type: 'TEXT' }], rows: () => [] }))
fails('col type', () => any.createModule('m', { columns: [{ name: 'x', type: 1 }], rows: () => [] }))
fails('col type', () => any.createModule('m', { columns: [{ name: 'x', type: 'BAD' }], rows: () => [] }))
fails('hidden', () => any.createModule('m', { columns: [{ name: 'x', type: 'TEXT', hidden: 'y' }], rows: () => [] }))
fails('direct', () => any.createModule('m', { columns: col, rows: () => [], directOnly: 1 }))
fails('big', () => any.createModule('m', { columns: col, rows: () => [], useBigIntArguments: 1 }))
const db = new DatabaseSync(':memory:')
db.createModule('simple', {
  columns: [
    { name: 'id', type: 'INTEGER' },
    { name: 'name', type: 'TEXT' }
  ],
  *rows() {
    yield [1, 'Alice']
    yield [2, 'Bob']
  }
})
db.exec('CREATE VIRTUAL TABLE t1 USING simple')
show('simple', db.prepare('SELECT * FROM t1').all())
show('eponymous', db.prepare('SELECT rowid, name FROM simple WHERE id = 2').all())
const arr = (name: string, rows: (...a: any[]) => any): void => db.createModule(name, { columns: [{ name: 'v', type: 'ANY' }], rows })
arr('arr', () => [[10], [20], [30]])
show('arr', db.prepare('SELECT sum(v) s FROM arr').get())
arr('empty', () => [])
show('empty', db.prepare('SELECT * FROM empty').all())
arr('notiter', () => 5)
fails('notiter', () => db.prepare('SELECT * FROM notiter').all())
arr('nonext', () => ({}))
fails('nonext', () => db.prepare('SELECT * FROM nonext').all())
arr('badnext', () => ({ next: () => 1 }))
fails('badnext', () => db.prepare('SELECT * FROM badnext').all())
arr('badrow', () => [1, null])
show('badrow', db.prepare('SELECT v FROM badrow').all())
arr('throws', () => {
  throw new Error('rows threw')
})
fails('throws', () => db.prepare('SELECT * FROM throws').all())
arr('midthrow', function* (): Generator<any> {
  yield [1]
  throw new Error('mid')
})
fails('midthrow', () => db.prepare('SELECT * FROM midthrow').all())
arr('badvalue', () => [[{}]])
fails('badvalue', () => db.prepare('SELECT * FROM badvalue').all())
db.createModule('series', {
  columns: [
    { name: 'value', type: 'INTEGER' },
    { name: 'start', type: 'INTEGER', hidden: true },
    { name: 'stop', type: 'INTEGER', hidden: true }
  ],
  *rows(start: any, stop: any) {
    try {
      for (let i = start ?? 0; i <= (stop ?? 3); i++) yield [i]
    } finally {
      show('fin', [start, stop])
    }
  }
})
show('series', db.prepare('SELECT value FROM series(1, 4)').all().length)
show('partial', db.prepare('SELECT value FROM series(2)').all())
show('limit', db.prepare('SELECT value FROM series LIMIT 2').all())
show('hidden', db.prepare('SELECT value, start, stop FROM series(3, 3)').all())
for (const row of db.prepare('SELECT value FROM series(5, 9)').iterate()) {
  show('row', row.value)
  if (row.value === 6) break
}
db.exec('CREATE TABLE t(a); INSERT INTO t VALUES (1),(2)')
show('join', db.prepare('SELECT t.a, s.value FROM t, series(0, t.a) s ORDER BY 1, 2').all().length)
show('distinct', db.prepare('SELECT DISTINCT value FROM series s, t WHERE s.start = t.a AND s.stop = t.a').all())
db.createModule('bigarg', {
  columns: [
    { name: 'v', type: 'TEXT' },
    { name: 'p', type: 'INTEGER', hidden: true }
  ],
  rows: (p: any) => [[typeof p]],
  useBigIntArguments: true
})
show('big', db.prepare('SELECT v FROM bigarg(1)').get())
db.createModule('direct', { columns: [{ name: 'v', type: 'TEXT' }], rows: () => [['d']], directOnly: true })
db.exec('CREATE VIEW vw AS SELECT * FROM direct')
fails('direct', () => db.prepare('SELECT * FROM vw').all())
db.createModule('quo"te', { columns: [{ name: 'a"b', type: 'TEXT' }], rows: () => [['q']] })
show('quote', db.prepare('SELECT * FROM "quo""te"').get())
fails('readonly', () => db.exec('INSERT INTO t1 VALUES (1, 2)'))
arr('closer', () => {
  db.close()
  return []
})
fails('closer', () => db.prepare('SELECT * FROM closer').all())
arr('finthrow', function* (): Generator<any> {
  try {
    yield [1]
    yield [2]
  } finally {
    throw new Error('cleanup')
  }
})
fails('finthrow', () => db.prepare('SELECT * FROM finthrow LIMIT 1').all())
const open = db.prepare('SELECT value FROM series(1, 9)').iterate()
open.next()
db.close()
fails('closed', () => db.createModule('m', { columns: loose(col), rows: () => [] }))
