import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

// http.Server.listen on a held port: the compiled program must emit node's
// EADDRINUSE 'error' instead of reporting 'listening' (see the program's header).
const root = resolve(import.meta.dirname, '..')
const output = resolve(root, 'apps/hono-mongodb-todo/dist')
const options = { cwd: root, encoding: 'utf8', env: { ...process.env, TMPDIR: output } }

// The caller owns the shared compiler build window; this never rebuilds dist.
const compiledOutputOf = (name) => {
  const source = resolve(root, `apps/hono-mongodb-todo/correctness/native/${name}.ts`)
  const executable = resolve(output, name) + (process.platform === 'win32' ? '.exe' : '')
  execFileSync(process.execPath, [resolve(root, 'scripts/build.mjs'), source, '--out', output, '--exe', executable, '--globals'], {
    ...options,
    stdio: 'inherit'
  })
  return { source, actual: execFileSync(executable, [], { ...options, timeout: 15000 }) }
}

for (const name of ['http-listen-error', 'http-close-keeps-open-connections']) {
  const { source, actual } = compiledOutputOf(name)
  assert.equal(actual, execFileSync(process.execPath, [source], { ...options, timeout: 15000 }))
}
assert.equal(compiledOutputOf('http-listen-callback-throws').actual, 'caught listening handler failed\ntimer ran\n')
console.log('HTTP_LISTEN_ERROR_PARITY_OK')
