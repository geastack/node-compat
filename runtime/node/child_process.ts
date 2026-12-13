// Typed `node:child_process` surface over the generated facade.
//
// The generated facade declares `spawn(...args: unknown[]): never`, which is
// honest about the run time (nothing here can start a process) but not about
// the TYPE: a caller that stores the result -- a database driver's
// helper-process manager keeps `this._child = spawn(...)` and then subscribes
// `this._child.on('error', ...)` -- sees its field narrowed to `never` and
// fails to type-check. Node declares a `ChildProcess`, an EventEmitter, so
// that is what `spawn` states here. Spawning still throws the facade's
// not-implemented error; every other export is the facade's own.

import { Buffer } from './buffer'
import type { BufferEncoding } from './buffer'
import { EventEmitter } from './events'
import { nodeNotImplemented } from './not-implemented'

export * from './generated/facades/child_process'

export type StdioOption = 'pipe' | 'overlapped' | 'ignore' | 'inherit' | 'ipc'

export interface SpawnOptions {
  cwd?: string
  env?: Record<string, string | undefined>
  argv0?: string
  stdio?: StdioOption | readonly (StdioOption | number | null | undefined)[]
  detached?: boolean
  uid?: number
  gid?: number
  shell?: boolean | string
  windowsHide?: boolean
  timeout?: number
  killSignal?: string | number
}

export class ChildProcess extends EventEmitter {
  readonly pid: number | undefined = undefined
  readonly exitCode: number | null = null
  readonly signalCode: string | null = null
  readonly killed: boolean = false
  readonly spawnfile: string = ''
  readonly spawnargs: string[] = []

  kill(_signal?: string | number): boolean {
    return nodeNotImplemented('node:child_process', 'ChildProcess.kill')
  }

  ref(): void {
    nodeNotImplemented('node:child_process', 'ChildProcess.ref')
  }

  unref(): void {
    nodeNotImplemented('node:child_process', 'ChildProcess.unref')
  }
}

export function spawn(_command: string, _args?: readonly string[], _options?: SpawnOptions): ChildProcess {
  return nodeNotImplemented('node:child_process', 'spawn')
}

/** @gea-host-inert */
declare function __gea_node_spawn_sync(command: string, argv: string, cwd: string, env: string, input: Uint8Array, stdio: number): string
/** @gea-host-inert */
declare function __gea_node_spawn_sync_output(which: number): Buffer
/** @gea-host-inert */
declare function __gea_node_platform(): string
/** @gea-host-inert */
declare function __gea_node_net_errno_name(error: number): string

export interface SpawnSyncOptions extends SpawnOptions {
  input?: string | Uint8Array
  encoding?: BufferEncoding | 'buffer' | null
  maxBuffer?: number
}

export interface SpawnSyncReturns<T> {
  pid: number
  output: (T | null)[]
  stdout: T
  stderr: T
  status: number | null
  signal: string | null
  error?: Error
}

const signalNames: Record<number, string> = { 1: 'SIGHUP', 2: 'SIGINT', 3: 'SIGQUIT', 6: 'SIGABRT', 9: 'SIGKILL', 11: 'SIGSEGV', 13: 'SIGPIPE', 15: 'SIGTERM' }

// Per stream: 0 pipe, 1 inherit, 2 ignore -- packed as stdin + 3*stdout + 9*stderr.
// Adding 27 asks for the arguments to be passed verbatim (Windows only).
const stdioCode = (option: StdioOption | number | null | undefined): number =>
  option === 'inherit' || option === 0 || option === 1 || option === 2 ? 1 : option === 'ignore' ? 2 : 0

const packedStdio = (stdio: SpawnOptions['stdio']): number => {
  if (stdio === undefined) return 0
  if (typeof stdio === 'string') return stdioCode(stdio) * 13
  return stdioCode(stdio[0]) + 3 * stdioCode(stdio[1]) + 9 * stdioCode(stdio[2])
}

interface Invocation {
  command: string
  args: string[]
  verbatim: boolean
}

// `shell: true` runs the command line through the platform shell, as node does.
// cmd.exe does not read backslash-escaped quotes, so on Windows the line goes
// to it verbatim, as node's windowsVerbatimArguments does.
const shellInvocation = (command: string, args: readonly string[], shell: boolean | string): Invocation => {
  const line = [command, ...args].join(' ')
  if (__gea_node_platform() === 'win32') {
    const program = typeof shell === 'string' ? shell : 'cmd.exe'
    return { command: program, args: ['/d', '/s', '/c', `"${line}"`], verbatim: true }
  }
  return { command: typeof shell === 'string' ? shell : '/bin/sh', args: ['-c', line], verbatim: false }
}

/** node's `spawnSync`: run a program to completion and collect its output. */
export function spawnSync(command: string, options?: SpawnSyncOptions & { encoding: BufferEncoding }): SpawnSyncReturns<string>
export function spawnSync(command: string, args: readonly string[], options: SpawnSyncOptions & { encoding: BufferEncoding }): SpawnSyncReturns<string>
export function spawnSync(command: string, args?: readonly string[], options?: SpawnSyncOptions): SpawnSyncReturns<Buffer>
export function spawnSync(
  command: string,
  argsOrOptions?: readonly string[] | SpawnSyncOptions,
  maybeOptions?: SpawnSyncOptions
): SpawnSyncReturns<string> | SpawnSyncReturns<Buffer> {
  const args: readonly string[] = Array.isArray(argsOrOptions) ? argsOrOptions : []
  const options: SpawnSyncOptions = (Array.isArray(argsOrOptions) ? maybeOptions : (argsOrOptions as SpawnSyncOptions | undefined)) ?? {}
  const invocation: Invocation = options.shell ? shellInvocation(command, args, options.shell) : { command, args: [...args], verbatim: false }
  const environment =
    options.env === undefined
      ? ''
      : Object.entries(options.env)
          .filter((entry): entry is [string, string] => entry[1] !== undefined)
          .map(([key, value]) => `${key}=${value}`)
          .join('\u0000')
  const input: Uint8Array =
    options.input === undefined ? Buffer.alloc(0) : typeof options.input === 'string' ? Buffer.from(options.input, 'utf8') : options.input
  const answer = __gea_node_spawn_sync(
    invocation.command,
    invocation.args.join('\u0000'),
    options.cwd ?? '',
    environment,
    input,
    packedStdio(options.stdio) + (invocation.verbatim ? 27 : 0)
  ).split(' ')
  const status = Number(answer[0])
  const signal = Number(answer[1])
  const errnoValue = Number(answer[2])
  const pid = Number(answer[3])
  const requested = options.encoding
  const encoding: BufferEncoding | null = typeof requested === 'string' && requested !== 'buffer' ? requested : null
  const out = __gea_node_spawn_sync_output(1)
  const err = __gea_node_spawn_sync_output(2)
  const signalName = signal > 0 ? (signalNames[signal] ?? `SIG${signal}`) : null
  if (encoding !== null) {
    const stdout = out.toString(encoding)
    const stderr = err.toString(encoding)
    const result: SpawnSyncReturns<string> = { pid, output: [null, stdout, stderr], stdout, stderr, status: status < 0 ? null : status, signal: signalName }
    if (status < 0 && signal === 0) {
      const code = __gea_node_net_errno_name(errnoValue)
      const error = new Error(`spawnSync ${invocation.command} ${code}`) as Error & { code: string; errno: number; syscall: string; path: string }
      error.code = code
      error.errno = -errnoValue
      error.syscall = `spawnSync ${invocation.command}`
      error.path = invocation.command
      result.error = error
    }
    return result
  }
  const result: SpawnSyncReturns<Buffer> = { pid, output: [null, out, err], stdout: out, stderr: err, status: status < 0 ? null : status, signal: signalName }
  if (status < 0 && signal === 0) {
    const code = __gea_node_net_errno_name(errnoValue)
    const error = new Error(`spawnSync ${invocation.command} ${code}`) as Error & { code: string; errno: number }
    error.code = code
    error.errno = -errnoValue
    result.error = error
  }
  return result
}
