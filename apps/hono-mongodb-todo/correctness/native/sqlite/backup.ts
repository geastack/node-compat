import { URL } from 'node:url'
import { DatabaseSync, StatementSync, Database, Statement, Session, constants, backup } from 'node:sqlite'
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
import { rmSync } from 'node:fs'
const src = new DatabaseSync(':memory:')
src.exec(
  "CREATE TABLE t(v); WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x < 2000) INSERT INTO t SELECT 'some text value ' || x FROM c"
)
const path = 'backup.db'
const loose = (...v: any[]): any => v[0]
fails('src', () => backup(loose(1), path))
fails('path', () => backup(src, loose(1)))
fails('opts', () => backup(src, path, loose('x')))
fails('rate', () => backup(src, path, loose({ rate: 'x' })))
fails('rate', () => backup(src, path, loose({ rate: 1.5 })))
fails('rate', () => backup(src, path, loose({ rate: 0 })))
fails('source', () => backup(src, path, loose({ source: 1 })))
fails('target', () => backup(src, path, loose({ target: 1 })))
fails('progress', () => backup(src, path, loose({ progress: 1 })))
const rejects = async (name: string, run: () => Promise<number>): Promise<void> => {
  try {
    show(name, await run())
  } catch (e) {
    const x: any = e
    show(name, [x.name, x.message, x.code, x.errcode, x.errstr])
  }
}
const main = async (): Promise<void> => {
  rmSync(path, { force: true })
  const seen: any[] = []
  const pages = await backup(src, path, {
    rate: 7,
    progress: (p) => {
      seen.push(p)
    }
  })
  show('pages', [pages, seen.length, seen[0], seen[seen.length - 1]])
  const copy = new DatabaseSync(path)
  show('copy', copy.prepare('SELECT count(*) c, max(v) m FROM t').get())
  copy.close()
  await rejects('open', () => backup(src, '/nonexistent/dir/x.db'))
  await rejects('bad source', () => backup(src, path, { source: 'nope' }))
  await rejects('bad target', () => backup(src, path, { target: 'nope' }))
  await rejects('progress throws', () =>
    backup(src, path, {
      rate: 1,
      progress: () => {
        throw new Error('stop')
      }
    })
  )
  const p = backup(src, path)
  src.close()
  await rejects('closed midway', () => p)
  fails('closed', () => backup(src, path))
  rmSync(path, { force: true })
}
main().then(
  () => show('end', 1),
  (e: any) => show('rejected', e)
)
