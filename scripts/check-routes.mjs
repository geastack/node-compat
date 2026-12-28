import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'apps/hono-hello/dist'
rmSync(dist, { recursive: true, force: true })
execFileSync(process.execPath, ['scripts/build.mjs', 'apps/hono-hello/server.ts', '--out', dist], { stdio: 'inherit' })
if (!existsSync(join(dist, process.platform === 'win32' ? 'server.exe' : 'server'))) throw new Error('Missing server binary')
execFileSync(process.execPath, ['scripts/test-hono.mjs'], { stdio: 'inherit' })
