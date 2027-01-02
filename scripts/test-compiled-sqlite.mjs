import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const root = path.resolve(import.meta.dirname, '..')
const programs = path.join(root, 'apps/hono-mongodb-todo/correctness/native/sqlite')
const exec = promisify(execFile)
const recordingNode = process.argv[2] === '--record' ? process.argv[3] : undefined
const selected = recordingNode === undefined ? process.argv.slice(2) : process.argv.slice(4)
const names = fs
  .readdirSync(programs)
  .filter((file) => file.endsWith('.ts'))
  .map((file) => path.basename(file, '.ts'))
  .filter((name) => selected.length === 0 || selected.includes(name))
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'geastack-sqlite-'))

async function observe(name, command, args) {
  const cwd = path.join(scratch, name, 'cwd')
  fs.mkdirSync(cwd, { recursive: true })
  const { stdout } = await exec(command, args, { cwd, encoding: 'utf8', timeout: 60000 })
  return `${stdout}files left: ${fs.readdirSync(cwd).sort().join(' ')}\n`
}

async function build(name) {
  const output = path.join(scratch, name, 'build')
  const executable = path.join(output, name) + (process.platform === 'win32' ? '.exe' : '')
  await exec(
    process.execPath,
    [path.join(root, 'scripts/build.mjs'), path.join(programs, `${name}.ts`), '--out', output, '--exe', executable],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: { GEA_LTO: '0', GEA_OPT_LEVEL: '-O0', ...process.env }
    }
  )
  return executable
}

async function check(name) {
  const expected = path.join(programs, `${name}.expected.txt`)
  if (recordingNode !== undefined) {
    fs.writeFileSync(expected, await observe(name, recordingNode, ['--no-warnings', path.join(programs, `${name}.ts`)]))
    return
  }
  const actual = await observe(name, await build(name), [])
  assert.equal(actual, fs.readFileSync(expected, 'utf8'), name)
}

const pending = [...names]
const failures = []
const worker = async () => {
  for (let name = pending.shift(); name !== undefined; name = pending.shift()) {
    try {
      await check(name)
      console.log(`ok ${name}`)
    } catch (error) {
      failures.push(name)
      console.error(`not ok ${name}\n${error.stderr || error.message}`)
    }
  }
}
await Promise.all(Array.from({ length: Math.min(4, Math.max(1, os.availableParallelism() >> 2)) }, worker))
fs.rmSync(scratch, { recursive: true, force: true })
assert.deepEqual(failures, [])
console.log(recordingNode === undefined ? 'SQLITE_PARITY_OK' : 'SQLITE_EXPECTATIONS_RECORDED')
