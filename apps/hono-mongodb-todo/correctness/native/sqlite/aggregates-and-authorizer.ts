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
const any: any = db
db.exec("CREATE TABLE t(g, v); INSERT INTO t VALUES ('a',1),('a',2),('b',3),('b',4),('b',5)")
fails('name', () => any.aggregate(1, {}))
fails('opts', () => any.aggregate('x'))
fails('start', () => any.aggregate('x', {}))
fails('step', () => any.aggregate('x', { start: 0 }))
fails('inv', () => any.aggregate('x', { start: 0, step: (a: any) => a, inverse: 1 }))
db.aggregate('mysum', { start: 0, step: (acc, v) => acc + v })
db.aggregate('joined', { start: () => 'S', step: (acc, v) => acc + String(v), result: (acc) => acc + '.' })
db.aggregate('winsum', { start: 0, step: (acc, v) => acc + v, inverse: (acc, v) => acc - v })
db.aggregate('cnt', { start: 0, varargs: true, step: (acc, ...r) => acc + r.length })
db.aggregate('bigs', { start: 0n, useBigIntArguments: true, step: (acc, v) => acc + v })
show('sum', db.prepare('SELECT g, mysum(v) s, joined(v) j FROM t GROUP BY g').all())
show('win', db.prepare('SELECT v, winsum(v) OVER (ORDER BY v ROWS 1 PRECEDING) w FROM t').all())
show('cnt', db.prepare('SELECT cnt(g, v) c, cnt() z FROM t').get())
show('bigs', db.prepare('SELECT bigs(v) b FROM t').get())
show('empty', db.prepare('SELECT mysum(v) s, joined(v) j FROM t WHERE 0').get())
fails('notwin', () => db.prepare('SELECT mysum(v) OVER (ORDER BY v) FROM t').all())
db.aggregate('e1', {
  start: () => {
    throw new Error('start')
  },
  step: (a, _v) => a
})
fails('e1', () => db.prepare('SELECT e1(v) FROM t').get())
db.aggregate('e3', {
  start: 0,
  step: (a, _v) => a,
  result: () => {
    throw new Error('result')
  }
})
fails('e3', () => db.prepare('SELECT e3(v) FROM t').get())
db.aggregate('e4', {
  start: 0,
  step: (_a, _v) => {
    throw new Error('step')
  },
  result: () => {
    throw new Error('result')
  }
})
fails('e4', () => db.prepare('SELECT e4(v) FROM t').get())
db.aggregate('e5', { start: 0, step: (a, _v) => a, result: () => ({}) })
fails('e5', () => db.prepare('SELECT e5(v) FROM t').get())
db.aggregate('e6', {
  start: 0,
  step: (a, _v) => a,
  inverse: () => {
    throw new Error('inverse')
  }
})
fails('e6', () => db.prepare('SELECT e6(v) OVER (ORDER BY v ROWS 1 PRECEDING) FROM t').all())
const log: any[] = []
db.exec('CREATE TABLE x(a, b)')
db.setAuthorizer((code, a, b, c, d) => {
  log.push([code, a, b, c, d])
  return constants.SQLITE_OK
})
db.exec('INSERT INTO x VALUES (1, 2)')
db.prepare('SELECT a FROM x')
show('log', log)
db.setAuthorizer((code) => (code === constants.SQLITE_INSERT ? constants.SQLITE_DENY : constants.SQLITE_OK))
fails('deny', () => db.exec('INSERT INTO x VALUES (1, 2)'))
db.setAuthorizer((code, _t, col) => (code === constants.SQLITE_READ && col === 'b' ? constants.SQLITE_IGNORE : constants.SQLITE_OK))
show('ignore', db.prepare('SELECT * FROM x').all())
db.setAuthorizer(() => {
  throw new Error('auth')
})
fails('throw', () => db.prepare('SELECT 1'))
any.setAuthorizer(() => 'x')
fails('str', () => db.prepare('SELECT 1'))
any.setAuthorizer(() => 42)
fails('range', () => db.prepare('SELECT 1'))
const idle = (db.setAuthorizer(null), db.prepare('SELECT 1 v'))
let inner = ''
db.setAuthorizer(() => {
  try {
    idle.get()
    inner = 'ran'
  } catch (e) {
    inner = (e as Error).message
  }
  return 0
})
db.prepare('SELECT 2')
show('inner', inner)
db.setAuthorizer(() => {
  try {
    db.exec('SELECT 1')
  } catch (e) {
    inner = (e as any).code
  }
  return 0
})
db.prepare('SELECT 2')
show('inner', inner)
db.setAuthorizer(() => 1)
db.close()
db.open()
fails('kept', () => db.exec('SELECT 1'))
db.setAuthorizer(null)
db.exec('SELECT 1')
fails('bad auth', () => any.setAuthorizer(1))
fails('undefined auth', () => any.setAuthorizer())
