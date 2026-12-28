import { join } from 'node:path'
export default function register({ checkout, compiler, add }) {
  const nodeCompat = checkout('node-compat', 'scripts/test-package.mjs')
  // node-compat's scripts resolve the compiler from GEA_COMPILER_DIR before
  // node_modules, so this names the candidate even where no link is made.
  const env = { GEA_COMPILER_DIR: compiler }
  add('node-compat', 'test:package', nodeCompat, ['npm', 'run', 'test:package'], env)
  // The full HTTP framework test app, compiled from source and served:
  // `test:package` checks only the package's shape, so the 1.0.29 compiler
  // released with that app failing to certify and nothing here noticed. The build must emit a binary
  // and every route must answer exactly.
  const dist = join(nodeCompat, 'apps/hono-hello/dist')
  const binary = join(dist, process.platform === 'win32' ? 'server.exe' : 'server')
  const step = (argv) => `if (spawnSync(process.execPath, ${JSON.stringify(argv)}, { stdio: 'inherit', env }).status !== 0) process.exit(1)`
  add('node-compat', 'hono-hello build + routes', nodeCompat, [
    'node',
    '-e',
    [
      `const { rmSync, existsSync } = require('node:fs')`,
      `const { spawnSync } = require('node:child_process')`,
      `const env = { ...process.env, GEA_COMPILER_DIR: ${JSON.stringify(compiler)} }`,
      `rmSync(${JSON.stringify(dist)}, { recursive: true, force: true })`,
      step(['scripts/build.mjs', 'apps/hono-hello/server.ts', '--out', 'apps/hono-hello/dist']),
      `if (!existsSync(${JSON.stringify(binary)})) { console.error('the build emitted no server binary'); process.exit(1) }`,
      step(['scripts/test-hono.mjs'])
    ].join('\n')
  ])
}
