import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const sqliteSourceDirectory = fileURLToPath(new URL('../runtime/sqlite', import.meta.url))

const sqliteDefines = [
  'SQLITE_DEFAULT_MEMSTATUS=0',
  'SQLITE_ENABLE_COLUMN_METADATA',
  'SQLITE_ENABLE_DBSTAT_VTAB',
  'SQLITE_ENABLE_FTS3',
  'SQLITE_ENABLE_FTS3_PARENTHESIS',
  'SQLITE_ENABLE_FTS5',
  'SQLITE_ENABLE_GEOPOLY',
  'SQLITE_ENABLE_MATH_FUNCTIONS',
  'SQLITE_ENABLE_PERCENTILE',
  'SQLITE_ENABLE_PREUPDATE_HOOK',
  'SQLITE_ENABLE_RBU',
  'SQLITE_ENABLE_RTREE',
  'SQLITE_ENABLE_SESSION'
]

export const sqliteCompileFlags = () => [`-I${sqliteSourceDirectory}`, ...sqliteDefines.map((define) => `-D${define}`)]

const targetFlagsWithValue = new Set(['-arch', '-target', '-isysroot', '--sysroot'])
const targetFlag = /^(-m|-fsanitize|-fno-sanitize|-fno-omit-frame-pointer|--target=|--sysroot=|-g)/

export function engineTargetFlags(extra) {
  const words = extra ? extra.trim().split(/\s+/) : []
  const kept = []
  for (let index = 0; index < words.length; index++) {
    if (targetFlagsWithValue.has(words[index])) kept.push(words[index], words[++index])
    else if (targetFlag.test(words[index])) kept.push(words[index])
  }
  return kept
}

function engineCacheDirectory(env) {
  if (env.GEA_SQLITE_CACHE_DIR) return path.resolve(env.GEA_SQLITE_CACHE_DIR)
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Caches', 'geastack', 'sqlite')
  if (process.platform === 'win32') return path.join(env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'geastack', 'sqlite')
  return path.join(env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'geastack', 'sqlite')
}

function engineFlags(extra) {
  const targetFlags = engineTargetFlags(extra)
  const sanitized = targetFlags.some((flag) => flag.startsWith('-fsanitize'))
  return [
    '-x',
    'c',
    '-std=gnu11',
    '-O2',
    '-w',
    ...(process.platform === 'win32' ? [] : ['-fPIC', '-fvisibility=hidden']),
    ...(process.platform === 'linux' ? ['-ffunction-sections', '-fdata-sections', '-pthread'] : []),
    ...(sanitized ? ['-DSQLITE_OMIT_LOOKASIDE'] : []),
    ...sqliteCompileFlags(),
    ...targetFlags
  ]
}

function engineKey(cxx, flags) {
  const hash = crypto.createHash('sha256')
  const version = spawnSync(cxx, ['--version'], { encoding: 'utf8' }).stdout ?? ''
  hash.update(
    JSON.stringify({ cxx, version, flags: flags.filter((flag) => !flag.startsWith('-I')), platform: process.platform, arch: process.arch })
  )
  for (const name of ['sqlite3.c', 'sqlite3.h']) hash.update(fs.readFileSync(path.join(sqliteSourceDirectory, name)))
  return hash.digest('hex').slice(0, 32)
}

const run = (command, args) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (error) => resolve({ ok: false, stderr: String(error) }))
    child.on('close', (code) => resolve({ ok: code === 0, stderr }))
  })

export async function sqliteEngineObject(cxx, env = process.env) {
  const flags = engineFlags(env.GEA_CXX_EXTRA)
  const directory = engineCacheDirectory(env)
  const object = path.join(directory, `sqlite3-${engineKey(cxx, flags)}.o`)
  if (fs.existsSync(object)) return { ok: true, object, cached: true }
  fs.mkdirSync(directory, { recursive: true })
  const partial = `${object}.${process.pid}.${crypto.randomUUID()}`
  const outcome = await run(cxx, [...flags, '-c', path.join(sqliteSourceDirectory, 'sqlite3.c'), '-o', partial])
  if (!outcome.ok) {
    fs.rmSync(partial, { force: true })
    return { ok: false, stderr: outcome.stderr }
  }
  fs.renameSync(partial, object)
  return { ok: true, object, cached: false }
}
