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
db.exec("CREATE TABLE t(v, n); INSERT INTO t VALUES (1, 'a'), (3, null), (5, 'c')")
interface Acc {
  sum: number
  count: number
}
db.aggregate('avg2', {
  start: (): Acc => ({ sum: 0, count: 0 }),
  step: (acc: Acc, v: number): Acc => {
    acc.sum += v
    acc.count++
    return acc
  },
  result: (acc: Acc) => acc.sum / acc.count
})
show('avg2', db.prepare('SELECT avg2(v) a FROM t').get())
db.aggregate('list', {
  start: (): any[] => [],
  step: (acc: any[], v) => {
    acc.push(v)
    return acc
  },
  result: (acc: any[]) => JSON.stringify(acc)
})
show('list', db.prepare('SELECT list(n) a FROM t').get())
db.aggregate('words', {
  start: (): string[] => [],
  step: (acc: string[], v: string | null) => [...acc, v === null ? '-' : v],
  result: (acc: string[]) => acc.join('|')
})
show('words', db.prepare('SELECT words(n) a FROM t').get())
db.function('up', (s: string | null): string | null => (s === null ? null : s.toUpperCase()))
show('up', db.prepare('SELECT up(n) u FROM t').all())
db.function('big', { useBigIntArguments: true }, (n: bigint) => n * 2n)
show('big', db.prepare('SELECT big(21) b').get())
db.function('blen', (b: Uint8Array) => b.length)
show('blen', db.prepare("SELECT blen(x'010203') b").get())
const params: (string | number | null)[] = ['q', null, 3]
show('spread', db.prepare('SELECT ? a, ? b, ? c').get(...params))
const named: { a: string; b: string | null } = { a: 'x', b: null }
show('named', db.prepare('SELECT $a a, $b b').get(named))
interface Row {
  v: number
  n: string | null
}
const rows = db.prepare('SELECT * FROM t').all() as Row[]
show(
  'typed',
  rows.map((r) => r.v + ':' + r.n)
)
let total = 0
for (const row of db.prepare('SELECT v FROM t').iterate()) total += (row as Row).v
show('total', total)
const one = db.prepare('SELECT * FROM t WHERE v = ?').get(3) as Row | undefined
show('one', one === undefined ? 'none' : one.n === null)
show('none', (db.prepare('SELECT * FROM t WHERE v = ?').get(99) as Row | undefined) === undefined)
const r = db.prepare('INSERT INTO t VALUES (?, ?)').run(7, 'z')
show('changes', Number(r.changes) + 1)
