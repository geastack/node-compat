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
const db = new DatabaseSync(':memory:')
db.exec('CREATE TABLE t(a INTEGER PRIMARY KEY, b TEXT)')
const sql = db.createTagStore(2)
show('run', sql.run`INSERT INTO t(b) VALUES (${'x'})`)
show('run', sql.run`INSERT INTO t(b) VALUES (${'y'})`)
show('size', [sql.size, sql.capacity, sql.db === db])
show('all', sql.all`SELECT * FROM t`)
show('get', sql.get`SELECT * FROM t WHERE a = ${2}`)
show('size', sql.size)
show('undefined', sql.get`SELECT * FROM t WHERE a = ${99}`)
for (const r of sql.iterate`SELECT b FROM t`) show('it', r.b)
fails('qm', () => sql.get`SELECT ?`)
fails('syntax', () => sql.get`SELEC`)
fails('none', () => sql.get`-- x`)
fails('obj', () => sql.get`SELECT ${{}}`)
fails('notag', () => loose(sql).get(1))
fails('notag', () => loose(sql).get())
fails('parts', () => loose(sql).get([1]))
sql.clear()
show('size', sql.size)
fails('cap', () => loose(db).createTagStore('x'))
fails('cap', () => db.createTagStore(0))
fails('cap', () => db.createTagStore(1.5))
fails('cap', () => db.createTagStore(2 ** 31))
show('cap', db.createTagStore().capacity)
const s = db.createSession()
const other = new DatabaseSync(':memory:')
other.exec('CREATE TABLE t(a INTEGER PRIMARY KEY, b TEXT)')
db.exec("INSERT INTO t VALUES (10, 'ten'); UPDATE t SET b = 'z' WHERE a = 1")
const cs = s.changeset()
show('cs', cs)
show('ps', s.patchset().length)
show('conf', other.applyChangeset(cs))
show('rows', other.prepare('SELECT * FROM t').all())
const kinds: number[] = []
show(
  'omit',
  other.applyChangeset(cs, {
    onConflict: (k) => {
      kinds.push(k)
      return constants.SQLITE_CHANGESET_OMIT
    }
  })
)
show('kinds', kinds)
show('rows', other.prepare('SELECT * FROM t').all())
show('filter', other.applyChangeset(cs, { filter: (t) => t !== 't' }))
fails('filter throws', () =>
  other.applyChangeset(cs, {
    filter: () => {
      throw new Error('flt')
    }
  })
)
fails('conflict throws', () =>
  other.applyChangeset(cs, {
    onConflict: () => {
      throw new Error('cnf')
    }
  })
)
fails('conflict bad', () => other.applyChangeset(cs, { onConflict: () => 99 }))
fails('conflict str', () => other.applyChangeset(cs, loose({ onConflict: () => 'x' })))
fails('garbage', () => other.applyChangeset(new Uint8Array([1, 2, 3, 4, 5, 6])))
fails('type', () => loose(other).applyChangeset('x'))
fails('filter undefined', () => loose(other).applyChangeset(cs, { filter: undefined }))
fails('empty', () => other.applyChangeset(new Uint8Array(0)))
s.close()
fails('closed', () => s.changeset())
fails('closed', () => s.close())
s[Symbol.dispose]()
fails('opts', () => loose(db).createSession(undefined))
fails('opts', () => loose(db).createSession({ table: 1 }))
const s3 = db.createSession({ table: 't', db: 'main' })
db.close()
fails('db closed', () => s3.changeset())
fails('db closed', () => s3.close())
const a = new DatabaseSync(':memory:')
a.exec("CREATE TABLE z(q); INSERT INTO z VALUES ('ser')")
const img = a.serialize()
show('img', [img.length, img[0]])
show('empty img', new DatabaseSync(':memory:').serialize().length)
fails('ser name', () => a.serialize('nope'))
fails('ser num', () => loose(a).serialize(1))
const b = new DatabaseSync(':memory:')
const bs = b.prepare('SELECT 1')
b.deserialize(img)
show('des', b.prepare('SELECT * FROM z').all())
fails('fin', () => bs.get())
fails('des', () => loose(b).deserialize('x'))
fails('des', () => b.deserialize(new Uint8Array(0)))
fails('des', () => loose(b).deserialize(img, 1))
fails('des', () => loose(b).deserialize(img, { dbName: 1 }))
fails('des', () => b.deserialize(img, { dbName: 'nope' }))
b.deserialize(new Uint8Array([1, 2, 3]))
fails('bad image', () => b.prepare('SELECT * FROM z').all())
fails('ext', () => a.enableLoadExtension(true))
fails('ext', () => a.loadExtension('x'))
fails('ext', () => loose(a).enableLoadExtension(1))
const e = new DatabaseSync(':memory:', { allowExtension: true })
fails('ext num', () => loose(e).loadExtension(1))
try {
  e.loadExtension('/nonexistent/ext')
  show('no', 1)
} catch (x) {
  show('load', [(x as any).name, (x as any).code])
}
e.enableLoadExtension(false)
fails('ext', () => e.loadExtension('x'))
fails('defensive', () => a.exec('PRAGMA writable_schema=ON; DELETE FROM sqlite_schema'))
a.enableDefensive(false)
fails('defensive', () => a.exec('PRAGMA writable_schema=ON; DELETE FROM sqlite_schema'))
fails('defensive', () => loose(a).enableDefensive())
