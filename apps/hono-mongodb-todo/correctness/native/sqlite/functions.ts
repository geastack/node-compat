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
fails('name', () => any.function(1, () => 1))
fails('opts', () => any.function('f', 1, () => 1))
fails('opts undefined', () => any.function('f', undefined, () => 1))
fails('fn', () => any.function('f'))
fails('fn2', () => any.function('f', {}, 1))
fails('bad opt', () => any.function('f', { varargs: 1 }, () => 1))
db.function('one', () => 1)
db.function('sum2', (a: number, b: number) => a + b)
db.function('va', { varargs: true }, (...a: any[]) => a.length)
db.function('kind', (v: any) => (v === null ? 'null' : typeof v === 'object' ? 'bytes' + v.length : typeof v))
db.function('bigkind', { useBigIntArguments: true }, (v: any) => typeof v)
db.function('ret', (n: number): any => [null, undefined, 1.5, 'txt', new Uint8Array([1, 2]), 5n, new Uint8Array(0)][n])
db.function('bad', (n: number): any => [true, {}, [], new Date(0), 2n ** 64n, Promise.resolve(1)][n])
show('one', db.prepare('SELECT one() v').get())
show('sum', db.prepare('SELECT sum2(1, 2.5) v').get())
show('va', db.prepare('SELECT va() a, va(1,2,3) b').get())
show('kind', db.prepare("SELECT kind(1) a, kind('x') b, kind(x'0102') c, kind(NULL) d, kind(1.5) e, bigkind(1) f").get())
for (let i = 0; i < 7; i++) show('ret ' + i, db.prepare('SELECT ret(?) v, typeof(ret(?)) t').get(i, i))
for (let i = 0; i < 6; i++) fails('bad ' + i, () => db.prepare('SELECT bad(?)').get(i))
fails('arity', () => db.prepare('SELECT sum2(1)').get())
fails('oor arg', () => db.prepare('SELECT kind(9007199254740993)').get())
class Mine extends Error {
  extra = 7
}
db.function('boom', () => {
  throw new Mine('inner')
})
try {
  db.prepare('SELECT boom()').get()
} catch (e) {
  show('mine', [e instanceof Mine, (e as Mine).message, (e as Mine).extra])
}
db.function('boomstr', () => {
  throw 'plain'
})
try {
  db.exec('SELECT boomstr()')
} catch (e) {
  show('str', e)
}
db.function('nested', (n: number) => db.prepare('SELECT sum2(?, 1) v').get(n).v * 2)
show('nested', db.prepare('SELECT nested(5) v').get())
db.function('caught', () => {
  try {
    db.prepare('SELECT boom()').get()
    return 'no'
  } catch (e) {
    return (e as Error).message
  }
})
show('caught', db.prepare('SELECT caught() v').get())
db.function('closer', () => {
  db.close()
  return 1
})
fails('closer', () => db.prepare('SELECT closer()').get())
show('open', db.isOpen)
let re: any = null
db.function('reent', () => re.get())
re = db.prepare('SELECT reent() v')
fails('reent', () => re.get())
db.function('reent', () => {
  re.close()
  return 1
})
fails('reent close', () => re.get())
db.function('det', { deterministic: true }, (n: number) => n)
db.exec('CREATE TABLE t(a); CREATE INDEX i ON t(det(a))')
fails('nondet', () => db.exec('CREATE INDEX j ON t(one())'))
db.function('dir', { directOnly: true }, () => 1)
db.exec('CREATE VIEW v AS SELECT dir() d')
fails('direct', () => db.prepare('SELECT * FROM v').get())
db.exec('INSERT INTO t VALUES (1),(2),(3)')
let n = 0
db.function('at2', () => {
  n++
  if (n === 2) throw new Error('second')
  return n
})
fails('mid', () => db.prepare('SELECT at2() FROM t').all())
show('after', db.prepare('SELECT count(*) c FROM t').get())
db.function('one', () => 'replaced')
show('replaced', db.prepare('SELECT one() v').get())
