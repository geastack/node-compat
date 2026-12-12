import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

// The synchronous host surface a compiler or build tool drives -- fs, spawnSync,
// process, module, v8, URL -- compared line for line with node.
const root = resolve(import.meta.dirname, '..')
const output = resolve(root, 'apps/nest-node-probe/dist')
const source = resolve(root, 'apps/nest-node-probe/correctness/sync-host.ts')
const executable = resolve(output, process.platform === 'win32' ? 'sync-host.exe' : 'sync-host')
const options = { cwd: root, encoding: 'utf8', env: { ...process.env, TMPDIR: output } }
const probeArgs = [output, process.execPath]
mkdirSync(output, { recursive: true })

execFileSync(process.execPath, [resolve(root, 'scripts/build.mjs'), source, '--out', output, '--exe', executable], {
  ...options,
  stdio: 'inherit'
})
const expected = execFileSync(process.execPath, ['--experimental-strip-types', source, ...probeArgs], options)
const actual = execFileSync(executable, probeArgs, { ...options, timeout: 30000 })

const expectedLines = expected.trim().split('\n')
const actualLines = actual.trim().split('\n')
assert.equal(actualLines.length, expectedLines.length, `line count\n--- node\n${expected}\n--- compiled\n${actual}`)
for (let i = 0; i < expectedLines.length; i++) assert.equal(actualLines[i], expectedLines[i], `line ${i + 1}`)
console.log(`SYNC_HOST_PARITY_OK:${expectedLines.length}`)
