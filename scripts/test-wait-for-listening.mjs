import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { waitForListening } from './wait-for-listening.mjs'

const port = 3315
const node = (source) => spawn(process.execPath, ['-e', source], { stdio: ['ignore', 'ignore', 'pipe'] })

const silent = node('setInterval(() => {}, 1000)')
const silentExit = once(silent, 'exit')
await assert.rejects(waitForListening(silent, port, 500), /not listening on port 3315 after 500 ms/)
assert.deepEqual(await silentExit, [null, 'SIGTERM'])

const exited = node('process.exit(3)')
await assert.rejects(waitForListening(exited, port, 10000), /server exited \(3\) before listening/)

const missing = spawn('/nonexistent/gea-server', [], { stdio: ['ignore', 'ignore', 'pipe'] })
await assert.rejects(waitForListening(missing, port, 10000), { code: 'ENOENT' })

const ready = node(`process.stderr.write('gea-node: listening on http://127.0.0.1:${port}\\n'); setInterval(() => {}, 1000)`)
const readyExit = once(ready, 'exit')
await waitForListening(ready, port, 10000)
ready.kill()
await readyExit

console.log('WAIT_FOR_LISTENING_OK:4')
