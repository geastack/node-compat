import { spawnSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { createRequire, isBuiltin } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getHeapStatistics, startupSnapshot } from 'node:v8'

// argv: the scratch directory, then the node executable to spawn.
const scratch = resolve(process.argv[2] ?? '.', 'sync-host-probe')
rmSync(scratch, { recursive: true, force: true })
mkdirSync(join(scratch, 'a', 'b'), { recursive: true })

// Bytes that are not valid UTF-8 must reach the file unchanged.
const bytes = new Uint8Array([0, 1, 127, 128, 200, 255, 0xc3, 0x28])
writeFileSync(join(scratch, 'bytes.bin'), bytes)
console.log(`binary write: ${Array.from(readFileSync(join(scratch, 'bytes.bin'))).join(',')}`)
writeFileSync(join(scratch, 'text.txt'), 'café', 'latin1')
console.log(`latin1 write: ${Array.from(readFileSync(join(scratch, 'text.txt'))).join(',')}`)
const descriptor = openSync(join(scratch, 'fd.bin'), 'w')
writeSync(descriptor, new Uint8Array([255, 254, 0]))
writeSync(descriptor, 'ok')
closeSync(descriptor)
console.log(`fd write: ${Array.from(readFileSync(join(scratch, 'fd.bin'))).join(',')}`)
console.log(`readdir: ${readdirSync(scratch).sort().join(',')}`)
console.log(`dirent: ${readdirSync(scratch, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).join(',')}`)
console.log(`realpath same: ${realpathSync(scratch) === realpathSync(join(scratch, 'a', '..'))}`)

// A child's stdout and stdin carry bytes; a quoted shell line survives cmd.exe.
const node = process.argv[3] ?? 'node'
const binary = spawnSync(node, ['-e', 'process.stdout.write(Buffer.from([0, 200, 255, 10]))'])
console.log(`spawn binary: ${binary.status} ${Array.from(binary.stdout).join(',')} pid ${binary.pid > 0}`)
const echoed = spawnSync(node, ['-e', 'process.stdin.pipe(process.stdout)'], { input: new Uint8Array([1, 2, 250]) })
console.log(`spawn input: ${Array.from(echoed.stdout).join(',')}`)
const shell = spawnSync('echo "quoted words"', { shell: true, encoding: 'utf8' })
console.log(`spawn shell: ${shell.status} ${shell.stdout.trim().replace(/"/g, '')}`)
const early = spawnSync(node, ['-e', 'process.exit(3)'], { input: 'x'.repeat(4 * 1024 * 1024) })
console.log(`spawn early exit: ${early.status}`)
const missing = spawnSync('definitely-not-a-program-xyz', [])
console.log(`spawn missing: ${missing.error !== undefined}`)

// process, module, v8, URL
const memory = process.memoryUsage()
console.log(`memory: ${memory.rss > 0}`)
console.log(`uptime: ${process.uptime() >= 0}`)
console.log(`builtin: ${isBuiltin('node:fs')} ${isBuiltin('not-a-module')}`)
const require = createRequire(pathToFileURL(join(scratch, 'x.js')).href)
let resolveFailed = false
try {
  require.resolve('no-such-package-anywhere')
} catch {
  resolveFailed = true
}
console.log(`resolve missing: ${resolveFailed}`)
console.log(`heap limit: ${getHeapStatistics().heap_size_limit > 0} snapshot ${Boolean(startupSnapshot.isBuildingSnapshot())}`)
console.log(`url relative: ${new URL('../x.d.ts', 'file:///a/b/c.ts').href}`)
console.log(`url query: ${new URL('?q=1', 'https://h.example/p/q?z').href}`)
const file = join(scratch, 'bytes.bin')
console.log(`file url round trip: ${fileURLToPath(pathToFileURL(file)) === file}`)

rmSync(scratch, { recursive: true })
console.log(`removed: ${!existsSync(scratch)}`)
