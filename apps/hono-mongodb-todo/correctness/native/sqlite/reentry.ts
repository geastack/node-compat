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
const fresh = (): DatabaseSync => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE data(value INTEGER); INSERT INTO data VALUES (1), (2), (3)')
  return db
}
const bindingReentry = (method: string): void => {
  const db = fresh()
  let statement: any = null
  const invoke = (params: any): any => {
    if (method === 'all') return statement.all(params)
    if (method === 'get') return statement.get(params)
    if (method === 'run') return statement.run(params)
    return statement.iterate(params).next().value
  }
  const params = loose({
    get $min(): any {
      fails(method + ' inner', () => invoke({ $min: 2 }))
      return 1
    }
  })
  statement = db.prepare('SELECT value FROM data WHERE value >= $min')
  show(method + ' outer', invoke(params))
}
for (const method of ['all', 'get', 'run', 'iterate']) bindingReentry(method)
const image = fresh().serialize()
const closing = (label: string, body: (db: DatabaseSync, close: () => void) => any): void => {
  const db = fresh()
  fails(label, () => body(db, () => db.close()))
}
closing('prepare', (db, close) =>
  db.prepare(
    'SELECT 1',
    loose({
      get returnArrays(): any {
        close()
        return false
      }
    })
  )
)
closing('function', (db, close) =>
  db.function(
    'f',
    loose({
      get useBigIntArguments(): any {
        close()
        return false
      }
    }),
    () => 1
  )
)
closing('aggregate', (db, close) =>
  db.aggregate(
    'f',
    loose({
      get start(): any {
        close()
        return 0
      },
      step: (a: any, _v: any) => a
    })
  )
)
closing('session', (db, close) =>
  db.createSession(
    loose({
      get db(): any {
        close()
        return 'main'
      }
    })
  )
)
closing('deserialize', (db, close) =>
  db.deserialize(
    image,
    loose({
      get dbName(): any {
        close()
        return 'main'
      }
    })
  )
)
closing('changeset', (db, close) =>
  db.applyChangeset(
    new Uint8Array(1),
    loose({
      get onConflict(): any {
        close()
        return undefined
      }
    })
  )
)
const db = fresh()
let statement: any = null
let action = ''
let iterator: any = null
db.function('act', (v: any) => {
  if (action === 'close db') fails('in', () => db.close())
  if (action === 'dispose db') {
    db[Symbol.dispose]()
    show('still open', db.isOpen)
  }
  if (action === 'close statement') fails('in', () => statement.close())
  if (action === 'dispose statement') fails('in', () => statement[Symbol.dispose]())
  if (action === 'run') fails('in', () => statement.run())
  if (action === 'iterate') fails('in', () => statement.iterate())
  if (action === 'next') fails('in', () => iterator.next().value)
  if (action === 'return') fails('in', () => iterator.return())
  if (action === 'other') show('in', db.prepare('SELECT count(*) c FROM data').get())
  action = ''
  return v
})
for (const next of ['close db', 'dispose db', 'close statement', 'dispose statement', 'run', 'iterate', 'other']) {
  statement = db.prepare('SELECT act(value) v FROM data')
  action = next
  fails(next, () => statement.all())
}
for (const next of ['next', 'return', 'close statement']) {
  statement = db.prepare('SELECT act(value) v FROM data')
  iterator = statement.iterate()
  action = next
  fails(next, () => iterator.next().value)
  fails(next + ' after', () => iterator.next().value)
}
db.exec('BEGIN')
show('tx', db.isTransaction)
db.exec('INSERT INTO data VALUES (9); ROLLBACK')
show('tx', [db.isTransaction, db.prepare('SELECT count(*) c FROM data').get()])
show('odd names', db.prepare('SELECT 1 AS "0", 2 AS "é", 3 AS "__proto__x", 4 AS "2", 5 AS a, 6 AS a, 7 AS "1"').get())
show('constructor', db.prepare('SELECT 1 AS "constructor", 2 AS "toString"').get())
