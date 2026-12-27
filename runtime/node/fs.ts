// node:fs subset needed by a database driver's handshake metadata, its optional
// TLS file loader, and (below) an HTTP framework's static-file middleware. Host
// syscalls are synchronous; Promise wrapping preserves the observable driver
// API without routing file bytes through a dynamic value.

import { Buffer } from './buffer'
import type { BufferEncoding } from './buffer'
import { Readable } from './stream'
import { nodeNotImplemented } from './not-implemented'
import { win32 } from './path'

/** @gea-host-inert */
declare function __gea_node_fs_access(path: string, mode: number): boolean
/** @gea-host-inert */
declare function __gea_node_fs_read_file(path: string): Buffer
/** @gea-host-inert */
declare function __gea_node_fs_read_file_range(path: string, start: number, length: number, positioned: boolean): Buffer
/** @gea-host-inert */
declare function __gea_node_fs_stat(path: string, followSymlinks: boolean): number
/** @gea-host-inert */
declare function __gea_node_fs_stat_field(field: number): number
/** @gea-host-inert */
declare function __gea_node_fs_write_file(path: string, data: Uint8Array, append: boolean): number
/** @gea-host-inert */
declare function __gea_node_fs_readdir(path: string): string
/** @gea-host-inert */
declare function __gea_node_fs_mkdir(path: string, recursive: boolean): number
/** @gea-host-inert */
declare function __gea_node_fs_realpath(path: string): string
/** @gea-host-inert */
declare function __gea_node_fs_rm(path: string, recursive: boolean, force: boolean): number
/** @gea-host-inert */
declare function __gea_node_fs_open(path: string, flags: string): number
/** @gea-host-inert */
declare function __gea_node_fs_write_fd(descriptor: number, data: Uint8Array): number
/** @gea-host-inert */
declare function __gea_node_fs_close(descriptor: number): number
/** @gea-host-inert */
declare function __gea_node_net_errno_name(error: number): string

const nodeFsConstants = {
  F_OK: 0,
  R_OK: 4,
  W_OK: 2,
  X_OK: 1,
  S_IFMT: 0o170000,
  S_IFREG: 0o100000,
  S_IFDIR: 0o040000,
  S_IFCHR: 0o020000,
  S_IFBLK: 0o060000,
  S_IFIFO: 0o010000,
  S_IFLNK: 0o120000,
  S_IFSOCK: 0o140000
}

/** @gea-host-inert */
declare function __gea_node_platform(): string

function filePath(path: string | URL): string {
  if (typeof path === 'string') return path
  if (path.protocol !== 'file:') throw new TypeError('The URL must be of scheme file')
  if (__gea_node_platform() === 'win32') return windowsFilePath(path)
  if (path.hostname !== '' && path.hostname !== 'localhost') throw new TypeError('File URL host must be localhost or empty')
  if (/%2f/i.test(path.pathname)) throw new TypeError('File URL path must not include encoded / characters')
  return decodeURIComponent(path.pathname)
}

// node's `fileURLToPath` on Windows: `file:///C:/a/b` is `C:\a\b`, and a URL
// with a host names a UNC share, `\\host\share\...`.
function windowsFilePath(path: URL): string {
  if (/%2f|%5c/i.test(path.pathname)) throw new TypeError('File URL path must not include encoded \\ or / characters')
  const pathname = decodeURIComponent(path.pathname.replace(/\//g, '\\'))
  if (path.hostname !== '' && path.hostname !== 'localhost') return `\\\\${path.hostname}${pathname}`
  const letter = pathname.charCodeAt(1) | 0x20
  if (pathname.length < 3 || letter < 97 || letter > 122 || pathname.charAt(2) !== ':')
    throw new TypeError('File URL path must be absolute')
  return pathname.slice(1)
}

export interface FsSystemError extends Error {
  errno: number
  code: string
  syscall: string
  path: string
}

function fsErrnoDescription(code: string, errnoValue: number): string {
  switch (code) {
    case 'EACCES':
      return 'permission denied'
    case 'EIO':
      return 'i/o error'
    case 'ELOOP':
      return 'too many symbolic links encountered'
    case 'ENAMETOOLONG':
      return 'name too long'
    case 'ENOENT':
      return 'no such file or directory'
    case 'ENOMEM':
      return 'not enough memory'
    case 'ENOTDIR':
      return 'not a directory'
    case 'EOVERFLOW':
      return 'value too large for defined data type'
    case 'EPERM':
      return 'operation not permitted'
    default:
      return `Unknown system error ${errnoValue}`
  }
}

function fsSystemError(errnoValue: number, syscall: string, path: string): FsSystemError {
  // node on Windows names the absolute path in a file-system error.
  if (path !== '' && __gea_node_platform() === 'win32') path = win32.resolve(path)
  const named = __gea_node_net_errno_name(errnoValue)
  const code = named === 'UNKNOWN' ? `Unknown system error ${errnoValue}` : named
  const error = new Error(`${code}: ${fsErrnoDescription(code, errnoValue)}, ${syscall} '${path}'`) as FsSystemError
  error.errno = -errnoValue
  error.code = code
  error.syscall = syscall
  error.path = path
  return error
}

export class Stats {
  dev: number
  ino: number
  mode: number
  nlink: number
  uid: number
  gid: number
  rdev: number
  size: number
  blksize: number
  blocks: number
  atimeMs: number
  mtimeMs: number
  ctimeMs: number
  birthtimeMs: number
  atime: Date
  mtime: Date
  ctime: Date
  birthtime: Date

  constructor(
    dev: number,
    ino: number,
    mode: number,
    nlink: number,
    uid: number,
    gid: number,
    rdev: number,
    size: number,
    blksize: number,
    blocks: number,
    atimeMs: number,
    mtimeMs: number,
    ctimeMs: number,
    birthtimeMs: number
  ) {
    this.dev = dev
    this.ino = ino
    this.mode = mode
    this.nlink = nlink
    this.uid = uid
    this.gid = gid
    this.rdev = rdev
    this.size = size
    this.blksize = blksize
    this.blocks = blocks
    this.atimeMs = atimeMs
    this.mtimeMs = mtimeMs
    this.ctimeMs = ctimeMs
    this.birthtimeMs = birthtimeMs
    this.atime = new Date(Math.round(atimeMs))
    this.mtime = new Date(Math.round(mtimeMs))
    this.ctime = new Date(Math.round(ctimeMs))
    this.birthtime = new Date(Math.round(birthtimeMs))
  }

  private isType(type: number): boolean {
    return (this.mode & nodeFsConstants.S_IFMT) === type
  }
  isFile(): boolean {
    return this.isType(nodeFsConstants.S_IFREG)
  }
  isDirectory(): boolean {
    return this.isType(nodeFsConstants.S_IFDIR)
  }
  isBlockDevice(): boolean {
    return this.isType(nodeFsConstants.S_IFBLK)
  }
  isCharacterDevice(): boolean {
    return this.isType(nodeFsConstants.S_IFCHR)
  }
  isSymbolicLink(): boolean {
    return this.isType(nodeFsConstants.S_IFLNK)
  }
  isFIFO(): boolean {
    return this.isType(nodeFsConstants.S_IFIFO)
  }
  isSocket(): boolean {
    return this.isType(nodeFsConstants.S_IFSOCK)
  }
}

export interface StatOptions {
  bigint?: boolean
}

function statPath(path: string | URL, options: StatOptions | undefined, syscall: string, member: string): Stats {
  if (options !== undefined && options.bigint === true) return nodeNotImplemented('fs', `${member} with bigint`)
  const filename = filePath(path)
  const errnoValue = __gea_node_fs_stat(filename, syscall === 'stat')
  if (errnoValue !== 0) throw fsSystemError(errnoValue, syscall, filename)
  return new Stats(
    __gea_node_fs_stat_field(0),
    __gea_node_fs_stat_field(1),
    __gea_node_fs_stat_field(2),
    __gea_node_fs_stat_field(3),
    __gea_node_fs_stat_field(4),
    __gea_node_fs_stat_field(5),
    __gea_node_fs_stat_field(6),
    __gea_node_fs_stat_field(7),
    __gea_node_fs_stat_field(8),
    __gea_node_fs_stat_field(9),
    __gea_node_fs_stat_field(10),
    __gea_node_fs_stat_field(11),
    __gea_node_fs_stat_field(12),
    __gea_node_fs_stat_field(13)
  )
}

export interface StatSyncOptions extends StatOptions {
  throwIfNoEntry?: boolean
}

export function statSync(path: string | URL, options?: StatSyncOptions & { throwIfNoEntry?: true }): Stats
export function statSync(path: string | URL, options: StatSyncOptions & { throwIfNoEntry: false }): Stats | undefined
export function statSync(path: string | URL, options?: StatSyncOptions): Stats | undefined {
  try {
    return statPath(path, options, 'stat', 'statSync')
  } catch (error) {
    if (options !== undefined && options.throwIfNoEntry === false && error instanceof Error && 'syscall' in error) {
      const failure = error as FsSystemError
      if (failure.code === 'ENOENT' || failure.code === 'ENOTDIR') return undefined
    }
    throw error
  }
}

export type StatCallback = (err: FsSystemError | null, stats: Stats | undefined) => void

export function stat(path: string | URL, optionsOrCallback: StatOptions | StatCallback, callback?: StatCallback): void {
  const options: StatOptions | undefined = typeof optionsOrCallback === 'function' ? undefined : optionsOrCallback
  const done: StatCallback | undefined = typeof optionsOrCallback === 'function' ? optionsOrCallback : callback
  if (done === undefined) throw new TypeError('The "cb" argument must be of type function. Received undefined')
  let stats: Stats | undefined
  let failure: FsSystemError | null = null
  try {
    stats = statPath(path, options, 'stat', 'stat')
  } catch (error) {
    if (error instanceof Error && 'syscall' in error) failure = error as FsSystemError
    else throw error
  }
  Promise.resolve().then(() => {
    done(failure, stats)
  })
}

export class FsPromises {
  async access(path: string | URL, mode: number = 0): Promise<void> {
    const filename = filePath(path)
    if (!__gea_node_fs_access(filename, mode)) throw new Error(`ENOENT: cannot access '${filename}'`)
  }

  readFile(path: string | URL, encoding: BufferEncoding): Promise<string>
  readFile(path: string | URL, encoding?: null): Promise<Buffer>
  async readFile(path: string | URL, encoding: BufferEncoding | null = null): Promise<Buffer | string> {
    const filename = filePath(path)
    if (!__gea_node_fs_access(filename, nodeFsConstants.R_OK)) {
      throw new Error(`ENOENT: cannot read '${filename}'`)
    }
    const bytes = __gea_node_fs_read_file(filename)
    return encoding === null ? bytes : bytes.toString(encoding)
  }

  async stat(path: string | URL, options?: StatOptions): Promise<Stats> {
    return statPath(path, options, 'stat', 'promises.stat')
  }
}

const nodeFsPromises = new FsPromises()

export { nodeFsConstants as constants, nodeFsPromises as promises }

export function existsSync(path: string | URL): boolean {
  return __gea_node_fs_access(filePath(path), nodeFsConstants.F_OK)
}

export interface ReadStreamOptions {
  start?: number
  end?: number
  encoding?: BufferEncoding
  highWaterMark?: number
}

// A real Readable: it delivers the actual bytes of the actual file (sliced to
// `start`/`end`, Node's byte range is inclusive of `end`), honors `encoding`
// via Readable's own `setEncoding`, and defers a read failure to the next
// microtask so a caller who attaches `.on('error', ...)` only after
// `createReadStream()` returns -- the normal pattern, and exactly what
// an HTTP framework's static-file middleware does -- still observes it, matching Node's
// async error-emission contract instead of throwing synchronously out of the
// constructor before anyone is listening.
//
// What is NOT real: there is no fd-based chunked read syscall bound on this
// target (see `statSync` above). A stream with `start` reads only that byte
// range at its offset (`__gea_node_fs_read_file_range`); one with only `end`
// reads that many bytes sequentially, as Node does, so FIFOs and /proc files a
// positioned read cannot serve still work; one with neither reads the whole
// file (`__gea_node_fs_read_file`). Either way the bytes are read
// synchronously up front and handed to `Readable` as a single push -- correct
// bytes, not incremental disk I/O.
interface StreamOptionError extends RangeError {
  code: string
}

function addNumericalSeparator(value: string): string {
  const start = value.startsWith('-') ? 1 : 0
  let grouped = ''
  let index = value.length
  for (; index >= start + 4; index -= 3) grouped = `_${value.slice(index - 3, index)}${grouped}`
  return `${value.slice(0, index)}${grouped}`
}

function streamPositionOutOfRange(name: string, range: string, received: number): StreamOptionError {
  const text = Number.isInteger(received) && Math.abs(received) > 2 ** 32 ? addNumericalSeparator(String(received)) : String(received)
  const error = new RangeError(`The value of "${name}" is out of range. It must be ${range}. Received ${text}`) as StreamOptionError
  error.code = 'ERR_OUT_OF_RANGE'
  return error
}

function validateStreamPosition(value: number, name: string): void {
  if (!Number.isInteger(value)) throw streamPositionOutOfRange(name, 'an integer', value)
  if (value < 0 || value > Number.MAX_SAFE_INTEGER) throw streamPositionOutOfRange(name, '>= 0 && <= 9007199254740991', value)
}

export class ReadStream extends Readable {
  constructor(path: string | URL, options: ReadStreamOptions = {}) {
    super(options.highWaterMark === undefined ? {} : { highWaterMark: options.highWaterMark })
    if (options.start !== undefined) validateStreamPosition(options.start, 'start')
    if (options.end !== undefined && options.end !== Infinity) {
      validateStreamPosition(options.end, 'end')
      if (options.start !== undefined && options.start > options.end) {
        throw streamPositionOutOfRange('start', `<= "end" (here: ${options.end})`, options.start)
      }
    }
    if (options.encoding !== undefined) this.setEncoding(options.encoding)
    const filename = filePath(path)
    try {
      const start = options.start ?? 0
      const end = options.end
      const bytes =
        options.start === undefined && end === undefined
          ? __gea_node_fs_read_file(filename)
          : __gea_node_fs_read_file_range(
              filename,
              start,
              end === undefined ? Infinity : end - start + 1,
              options.start !== undefined
            )
      this.push(bytes)
      this.push(null)
    } catch (error) {
      // A block body: `destroy` returns the stream, and an expression body made
      // this a `Promise<ReadStream>`, boxing every Readable subclass through
      // the typed `then`.
      Promise.resolve().then(() => {
        this.destroy(error instanceof Error ? error : new Error(String(error)))
      })
    }
  }
}

export function createReadStream(path: string | URL, options: ReadStreamOptions = {}): ReadStream {
  return new ReadStream(path, options)
}

// ---------------------------------------------------------------------------
// Synchronous calls for programs that drive the file system directly -- a
// compiler or build tool, not only a server. Each is one host call; a failure
// throws node's own system error (`code`, `errno`, `syscall`, `path`).
// ---------------------------------------------------------------------------

/** A failure answer from the string-returning calls: U+0001 and the errno. */
function failureOf(answer: string): number | null {
  return answer.length > 0 && answer.charCodeAt(0) === 1 ? Number(answer.slice(1)) : null
}

function readErrno(filename: string): number {
  const errnoValue = __gea_node_fs_stat(filename, true)
  return errnoValue !== 0 ? errnoValue : __gea_node_fs_stat(filename, false)
}

export interface ReadFileOptions {
  encoding?: BufferEncoding | null
  flag?: string
}

export function readFileSync(path: string | URL, options: BufferEncoding | (ReadFileOptions & { encoding: BufferEncoding })): string
export function readFileSync(path: string | URL, options?: (ReadFileOptions & { encoding?: null }) | null): Buffer
export function readFileSync(path: string | URL, options?: BufferEncoding | ReadFileOptions | null): string | Buffer {
  const filename = filePath(path)
  const encoding = typeof options === 'string' ? options : options === undefined || options === null ? null : (options.encoding ?? null)
  if (!__gea_node_fs_access(filename, nodeFsConstants.R_OK)) {
    const errnoValue = readErrno(filename)
    throw fsSystemError(errnoValue !== 0 ? errnoValue : 2, 'open', filename)
  }
  const bytes = __gea_node_fs_read_file(filename)
  return encoding === null ? bytes : bytes.toString(encoding)
}

export interface WriteFileOptions {
  encoding?: BufferEncoding | null
  flag?: string
  mode?: number
}

export function writeFileSync(path: string | URL, data: string | Uint8Array, options?: BufferEncoding | WriteFileOptions): void {
  const filename = filePath(path)
  const flag = typeof options === 'object' ? (options.flag ?? 'w') : 'w'
  const encoding: BufferEncoding = typeof options === 'string' ? options : (options?.encoding ?? 'utf8')
  // Bytes go to the file as they are; only a string is encoded first.
  const bytes = typeof data === 'string' ? Buffer.from(data, encoding) : data
  const errnoValue = __gea_node_fs_write_file(filename, bytes, flag.startsWith('a'))
  if (errnoValue !== 0) throw fsSystemError(errnoValue, 'open', filename)
}

export function appendFileSync(path: string | URL, data: string | Uint8Array): void {
  writeFileSync(path, data, { flag: 'a' })
}

/** One directory entry, as `readdirSync(dir, { withFileTypes: true })` hands them out. */
// Generic over the name's type, as node 22's declarations spell it (`Dirent<string>`).
export class Dirent<Name extends string = string> {
  readonly name: Name
  readonly parentPath: string
  readonly path: string
  private readonly kind: string
  constructor(name: Name, parentPath: string, kind: string) {
    this.name = name
    this.parentPath = parentPath
    this.path = parentPath
    this.kind = kind
  }
  isFile(): boolean {
    return this.kind === 'f'
  }
  isDirectory(): boolean {
    return this.kind === 'd'
  }
  isSymbolicLink(): boolean {
    return this.kind === 'l'
  }
  isBlockDevice(): boolean {
    return false
  }
  isCharacterDevice(): boolean {
    return false
  }
  isFIFO(): boolean {
    return false
  }
  isSocket(): boolean {
    return false
  }
}

export interface ReaddirOptions {
  encoding?: BufferEncoding | null
  withFileTypes?: boolean
  recursive?: boolean
}

function directoryEntries(path: string | URL): { readonly directory: string; readonly entries: readonly { readonly name: string; readonly kind: string }[] } {
  const directory = filePath(path)
  const answer = __gea_node_fs_readdir(directory)
  const errnoValue = failureOf(answer)
  if (errnoValue !== null) throw fsSystemError(errnoValue, 'scandir', directory)
  const entries: { name: string; kind: string }[] = []
  let start = 0
  while (start < answer.length) {
    const end = answer.indexOf('\u0000', start)
    const stop = end < 0 ? answer.length : end
    entries.push({ kind: answer.charAt(start), name: answer.slice(start + 1, stop) })
    start = stop + 1
  }
  return { directory, entries }
}

export function readdirSync(path: string | URL, options: ReaddirOptions & { withFileTypes: true }): Dirent[]
export function readdirSync(path: string | URL, options?: BufferEncoding | (ReaddirOptions & { withFileTypes?: false }) | null): string[]
export function readdirSync(path: string | URL, options?: BufferEncoding | ReaddirOptions | null): string[] | Dirent[] {
  const { directory, entries } = directoryEntries(path)
  if (typeof options === 'object' && options !== null && options.withFileTypes === true)
    return entries.map((entry) => new Dirent(entry.name, directory, entry.kind))
  return entries.map((entry) => entry.name)
}

export interface MakeDirectoryOptions {
  recursive?: boolean
  mode?: number
}

export function mkdirSync(path: string | URL, options?: number | MakeDirectoryOptions): string | undefined {
  const directory = filePath(path)
  const recursive = typeof options === 'object' && options.recursive === true
  const existed = recursive && __gea_node_fs_access(directory, nodeFsConstants.F_OK)
  const errnoValue = __gea_node_fs_mkdir(directory, recursive)
  if (errnoValue !== 0) throw fsSystemError(errnoValue, 'mkdir', directory)
  return recursive && !existed ? directory : undefined
}

function realpathOf(path: string | URL): string {
  const filename = filePath(path)
  const answer = __gea_node_fs_realpath(filename)
  const errnoValue = failureOf(answer)
  if (errnoValue !== null) throw fsSystemError(errnoValue, 'realpath', filename)
  return answer
}

export interface RealpathOptions {
  encoding?: BufferEncoding | null
}

// node's `realpathSync` is both callable and carries its `.native` twin. Here
// it is a host handle (`gea::node::FsRealpathSync`, see the plugin) rather than
// a Function with own data: a native Function's data slot is only readable in
// the block that installed it, and `realpathSync.native` is read from other
// modules. Both calls are the one implementation above, installed once when
// this module initializes. The interface is `declare`d because the compiler
// admits a host type row only for an ambient declaration.
/** node's `realpathSync`, with its `.native` twin (one implementation here). */
export declare interface RealpathSync {
  (path: string): string
  /** @gea-host-no-property-writes */
  native(path: string): string
}
/** @gea-host-inert */
declare function __gea_node_fs_realpath_sync(): RealpathSync
/** @gea-host-no-property-writes */
declare function __gea_node_fs_install_realpath(resolver: (path: string) => string): void

function realpathOfName(path: string): string {
  return realpathOf(path)
}

__gea_node_fs_install_realpath(realpathOfName)

export const realpathSync: RealpathSync = __gea_node_fs_realpath_sync()

export interface RmOptions {
  recursive?: boolean
  force?: boolean
}

export function rmSync(path: string | URL, options?: RmOptions): void {
  const filename = filePath(path)
  const errnoValue = __gea_node_fs_rm(filename, options?.recursive === true, options?.force === true)
  if (errnoValue !== 0) throw fsSystemError(errnoValue, 'rm', filename)
}

export function unlinkSync(path: string | URL): void {
  const filename = filePath(path)
  const errnoValue = __gea_node_fs_rm(filename, false, false)
  if (errnoValue !== 0) throw fsSystemError(errnoValue, 'unlink', filename)
}

export function openSync(path: string | URL, flags: string = 'r', _mode?: number): number {
  const filename = filePath(path)
  const descriptor = __gea_node_fs_open(filename, flags)
  if (descriptor < 0) throw fsSystemError(-descriptor, 'open', filename)
  return descriptor
}

export function writeSync(descriptor: number, data: string | Uint8Array): number {
  const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : data
  const written = __gea_node_fs_write_fd(descriptor, bytes)
  if (written < 0) throw fsSystemError(-written, 'write', '')
  return written
}

export function closeSync(descriptor: number): void {
  const errnoValue = __gea_node_fs_close(descriptor)
  if (errnoValue !== 0) throw fsSystemError(errnoValue, 'close', '')
}
