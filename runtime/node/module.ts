// Typed `node:module` surface over the generated facade: the parts a program
// that resolves packages itself (a compiler, a build tool) needs on a native
// target. `createRequire(...).resolve` implements node's resolution over the
// real file system; CALLING the returned `require` stays a not-implemented
// error, because a native executable has no JavaScript module loader to hand
// a module to. Every other export is the facade's own.

import { existsSync, readFileSync, statSync } from './fs'
import { dirname, isAbsolute, join, resolve } from './path'
import { fileURLToPath } from './url'
import { nodeNotImplemented } from './not-implemented'

// `NodeJS.Require` is a host handle (`gea::node::ModuleRequire`, see the
// plugin): the value is both callable and carries `resolve`, and a native
// Function has no own-property storage a caller in another module could read
// `resolve` back out of. The handle holds only its base directory; resolution
// stays the TypeScript below, installed once when this module initializes.
/** @gea-host-inert */
declare function __gea_node_module_require(fromDirectory: string): NodeJS.Require
/** @gea-host-no-property-writes */
declare function __gea_node_module_install_require(
  resolver: (fromDirectory: string, specifier: string) => string,
  loader: (specifier: string) => void
): void

export {
  constants,
  enableCompileCache,
  findPackageJSON,
  findSourceMap,
  flushCompileCache,
  getCompileCacheDir,
  getSourceMapsSupport,
  register,
  registerHooks,
  runMain,
  setSourceMapsSupport,
  stripTypeScriptTypes,
  syncBuiltinESMExports,
  wrap,
  Module,
  SourceMap
} from './generated/facades/module'

/** node 24's builtin module names, without the `node:` scheme. */
export const builtinModules: readonly string[] = [
  'assert',
  'assert/strict',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'dns/promises',
  'domain',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'inspector/promises',
  'module',
  'net',
  'os',
  'path',
  'path/posix',
  'path/win32',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'readline/promises',
  'repl',
  'stream',
  'stream/consumers',
  'stream/promises',
  'stream/web',
  'string_decoder',
  'sys',
  'timers',
  'timers/promises',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'util/types',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib'
]

// Builtins node only answers with the `node:` scheme.
const schemeOnly = new Set(['sea', 'sqlite', 'test', 'test/reporters'])

export function isBuiltin(specifier: string): boolean {
  const name = specifier.startsWith('node:') ? specifier.slice(5) : specifier
  return builtinModules.includes(name) || (specifier.startsWith('node:') && schemeOnly.has(name))
}

const isFile = (path: string): boolean => {
  const stats = statSync(path, { throwIfNoEntry: false })
  return stats !== undefined && stats.isFile()
}
const isDirectory = (path: string): boolean => {
  const stats = statSync(path, { throwIfNoEntry: false })
  return stats !== undefined && stats.isDirectory()
}

const extensions = ['.js', '.json', '.node']

function asFile(path: string): string | null {
  if (isFile(path)) return path
  for (const extension of extensions) if (isFile(path + extension)) return path + extension
  return null
}

function manifestOf(directory: string): Record<string, unknown> | null {
  const file = join(directory, 'package.json')
  if (!existsSync(file)) return null
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function asDirectory(path: string): string | null {
  const manifest = manifestOf(path)
  const main = manifest !== null && typeof manifest['main'] === 'string' ? manifest['main'] : null
  if (main !== null) {
    const entry = resolve(path, main)
    const found = asFile(entry) ?? asFile(join(entry, 'index'))
    if (found !== null) return found
  }
  return asFile(join(path, 'index'))
}

// The conditions `require` resolution matches, in node's priority.
const conditions = ['node', 'require', 'default']

function conditionalTarget(target: unknown): string | null {
  if (typeof target === 'string') return target
  if (Array.isArray(target)) {
    for (const item of target) {
      const found = conditionalTarget(item)
      if (found !== null) return found
    }
    return null
  }
  if (typeof target === 'object' && target !== null) {
    const record = target as Record<string, unknown>
    for (const key of Object.keys(record)) if (conditions.includes(key)) {
      const found = conditionalTarget(record[key])
      if (found !== null) return found
    }
  }
  return null
}

// A package's `exports` for one subpath (`.` or `./x`), patterns included.
function exportedTarget(exportsField: unknown, subpath: string): string | null {
  const isSubpathMap =
    typeof exportsField === 'object' && exportsField !== null && !Array.isArray(exportsField) && Object.keys(exportsField).some((key) => key.startsWith('.'))
  if (!isSubpathMap) return subpath === '.' ? conditionalTarget(exportsField) : null
  const map = exportsField as Record<string, unknown>
  if (subpath in map) return conditionalTarget(map[subpath])
  for (const key of Object.keys(map)) {
    const star = key.indexOf('*')
    if (star < 0) continue
    const prefix = key.slice(0, star)
    const suffix = key.slice(star + 1)
    if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix) || subpath.length < key.length - 1) continue
    const target = conditionalTarget(map[key])
    if (target !== null) return target.split('*').join(subpath.slice(prefix.length, subpath.length - suffix.length))
  }
  return null
}

function resolvePackage(specifier: string, fromDirectory: string): string | null {
  const parts = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  const name = parts.slice(0, nameLength).join('/')
  const rest = parts.slice(nameLength).join('/')
  for (let directory = fromDirectory; ; ) {
    const packageDirectory = join(directory, 'node_modules', name)
    if (isDirectory(packageDirectory)) {
      const manifest = manifestOf(packageDirectory)
      if (manifest !== null && manifest['exports'] !== undefined) {
        const target = exportedTarget(manifest['exports'], rest === '' ? '.' : `./${rest}`)
        if (target !== null) return resolve(packageDirectory, target)
      } else {
        const candidate = rest === '' ? packageDirectory : join(packageDirectory, rest)
        const found = asFile(candidate) ?? asDirectory(candidate)
        if (found !== null) return found
      }
    }
    const parent = dirname(directory)
    if (parent === directory) return null
    directory = parent
  }
}

/** The same type a CommonJS module's own `require` has (`NodeJS.Require`). */
export type NodeRequire = NodeJS.Require

function resolveFrom(fromDirectory: string, specifier: string): string {
  if (isBuiltin(specifier)) return specifier
  const relative = specifier.startsWith('./') || specifier.startsWith('../') || specifier === '.' || specifier === '..'
  const found = relative || isAbsolute(specifier)
    ? (() => {
        const path = resolve(fromDirectory, specifier)
        return asFile(path) ?? asDirectory(path)
      })()
    : resolvePackage(specifier, fromDirectory)
  if (found === null) {
    const error = new Error(`Cannot find module '${specifier}'`) as Error & { code: string }
    error.code = 'MODULE_NOT_FOUND'
    throw error
  }
  return found
}

function load(specifier: string): void {
  nodeNotImplemented('node:module', `require(${JSON.stringify(specifier)})`)
}

__gea_node_module_install_require(resolveFrom, load)

/** node's `createRequire`: a `require` whose `resolve` answers from `base`'s directory. */
export function createRequire(base: string | URL): NodeRequire {
  const filename = typeof base === 'string' && !base.startsWith('file:') ? base : fileURLToPath(base)
  return __gea_node_module_require(dirname(filename))
}
