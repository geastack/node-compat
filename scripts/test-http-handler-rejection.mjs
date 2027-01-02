import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import net from 'node:net'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { waitForListening } from './wait-for-listening.mjs'

const root = resolve(import.meta.dirname, '..')
const app = resolve(root, 'apps/http-handler-rejection')
const dist = resolve(app, 'dist')
const exe = resolve(dist, process.platform === 'win32' ? 'server.exe' : 'server')
mkdirSync(dist, { recursive: true })
execFileSync(process.execPath, [resolve(root, 'scripts/build.mjs'), 'server.ts', '--out', 'dist', '--exe', exe], {
  cwd: app,
  env: { ...process.env, TMPDIR: dist },
  stdio: ['ignore', 'ignore', 'inherit']
})

const exchange = (port, ...paths) =>
  new Promise((accept, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    let text = ''
    socket.setEncoding('utf8')
    socket.setTimeout(5000, () => socket.destroy(new Error(`${paths}: connection still open after 5s: ${text}`)))
    socket.on('data', (chunk) => (text += chunk))
    socket.on('error', reject)
    socket.on('close', () => accept(text))
    socket.write(paths.map((path) => `GET ${path} HTTP/1.1\r\nHost: localhost\r\n\r\n`).join(''))
  })

async function serve(port, env, drive) {
  const server = spawn(exe, [], { env: { ...process.env, ...env, PORT: String(port) }, stdio: ['ignore', 'ignore', 'pipe'] })
  const stopped = once(server, 'exit')
  let log = ''
  server.stderr.setEncoding('utf8')
  server.stderr.on('data', (chunk) => (log += chunk))
  try {
    await waitForListening(server, port, 10_000)
    await drive()
    return log
  } finally {
    server.kill()
    await stopped
  }
}

const failure = 'HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'
const rejections = {
  '/before-await': 'before await',
  '/after-await': 'after await',
  '/listener/typed-result': 'typed result',
  '/listener/optional-result': 'optional result 200',
  '/listener/one-parameter': 'one parameter',
  '/listener/no-parameter': 'no parameter',
  '/listener/sync': 'sync'
}

const log = await serve(3318, {}, async () => {
  for (const path of Object.keys(rejections)) assert.equal(await exchange(3318, path), failure, path)

  const truncated = await exchange(3318, '/mid-body')
  assert.match(truncated, /^HTTP\/1\.1 200 OK\r\n[^]*partial\r\n$/)
  assert.doesNotMatch(truncated, /500 Internal Server Error/)

  const hinted = await exchange(3318, '/after-early-hints')
  assert.ok(hinted.startsWith('HTTP/1.1 103 Early Hints\r\n') && hinted.endsWith(failure), hinted)

  const handled = await fetch('http://127.0.0.1:3318/listener/handled-by-program')
  assert.deepEqual([handled.status, await handled.text()], [503, 'handled'])

  const pipelined = await exchange(3318, '/after-end', '/ok', '/after-await', '/ok')
  assert.deepEqual(pipelined.match(/HTTP\/1\.1 \d+/g), ['HTTP/1.1 200', 'HTTP/1.1 200', 'HTTP/1.1 500'])

  const concurrent = await Promise.all(Array.from({ length: 50 }, () => exchange(3318, '/after-await')))
  assert.ok(concurrent.every((response) => response === failure))
})
for (const message of [...Object.values(rejections), 'mid body', 'after end', 'after early hints'])
  assert.match(log, new RegExp(`Uncaught TypeError: ${message}\n`))
assert.doesNotMatch(log, /handled by the program/)

await serve(3319, { EXPRESSION_BODY: '1' }, async () => {
  const response = await fetch('http://127.0.0.1:3319/')
  assert.equal(await response.text(), 'expression')
})
console.log('PASS: a rejected request handler answers 500, closes its connection and is logged')
