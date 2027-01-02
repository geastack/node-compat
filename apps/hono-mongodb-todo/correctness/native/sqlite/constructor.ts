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
const A: any = DatabaseSync
fails('no path', () => new A())
fails('num path', () => new A(5))
fails('nul', () => new A('a\0b'))
fails('bytes nul', () => new A(new Uint8Array([97, 0])))
fails('bytes', () => new A(new TextEncoder().encode(':memory:')).isOpen)
fails('url http', () => new DatabaseSync(new URL('http://a.b/c')))
fails('href bad', () => new A({ href: 'nope' }))
fails('href num', () => new A({ href: 1 }))
fails('opts undefined', () => new A(':memory:', undefined))
fails('opts null', () => new A(':memory:', null))
fails('opts num', () => new A(':memory:', 1))
for (const k of [
  'open',
  'readOnly',
  'enableForeignKeyConstraints',
  'enableDoubleQuotedStringLiterals',
  'allowExtension',
  'readBigInts',
  'returnArrays',
  'allowBareNamedParameters',
  'allowUnknownNamedParameters',
  'defensive',
  'timeout',
  'limits'
]) {
  const o: any = {}
  o[k] = 'x'
  fails(k, () => new A(':memory:', o))
  o[k] = undefined
  fails(k + ' undefined', () => new A(':memory:', o).isOpen)
}
fails('timeout 1.5', () => new A(':memory:', { timeout: 1.5 }))
fails('limit neg', () => new A(':memory:', { limits: { length: -1 } }))
fails('limit inf', () => new A(':memory:', { limits: { length: Infinity } }))
fails('limit str', () => new A(':memory:', { limits: { attach: '3' } }))
const c = new DatabaseSync(':memory:', { open: false })
show('closed', c.isOpen)
fails('exec closed', () => c.exec('SELECT 1'))
fails('prepare closed', () => c.prepare('SELECT 1'))
fails('tx closed', () => c.isTransaction)
fails('close closed', () => c.close())
fails('limits closed', () => c.limits.length)
c.open()
show('open', c.isOpen)
fails('open twice', () => c.open())
show('tx', c.isTransaction)
c.exec('BEGIN')
show('tx', c.isTransaction)
c.exec('ROLLBACK')
c[Symbol.dispose]()
c[Symbol.dispose]()
show('closed', c.isOpen)
fails('missing dir', () => new DatabaseSync('/nonexistent/dir/x.db'))
fails('readonly missing', () => new DatabaseSync('/nonexistent.db', { readOnly: true }))
show('same', DatabaseSync === Database)
show('same', StatementSync === Statement)
fails('illegal stmt', () => new (StatementSync as any)())
fails('illegal session', () => new (Session as any)())
show('constants', constants.SQLITE_RECURSIVE)
show('constants', constants)
const f = new DatabaseSync('file.db')
show('loc', (f.location() as string).endsWith('/file.db'))
show('loc', new DatabaseSync(':memory:').location())
show('loc', f.location('nope'))
fails('loc', () => (f as any).location(1))
f.exec("ATTACH 'other.db' AS other")
show('loc', (f.location('other') as string).endsWith('/other.db'))
const u = new DatabaseSync(new URL('file:///url.db?mode=memory'))
show('url loc', u.location())
