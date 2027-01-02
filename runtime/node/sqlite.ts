import { channel } from './diagnostics_channel'

export type SQLInputValue = null | number | bigint | string | boolean | undefined | ArrayBuffer | ArrayBufferView
export type SQLOutputValue = null | number | bigint | string | Uint8Array

export interface DatabaseLimits {
  length?: number | undefined
  sqlLength?: number | undefined
  column?: number | undefined
  exprDepth?: number | undefined
  compoundSelect?: number | undefined
  vdbeOp?: number | undefined
  functionArg?: number | undefined
  attach?: number | undefined
  likePatternLength?: number | undefined
  variableNumber?: number | undefined
  triggerDepth?: number | undefined
}

export interface DatabaseSyncOptions {
  open?: any
  readOnly?: any
  enableForeignKeyConstraints?: any
  enableDoubleQuotedStringLiterals?: any
  allowExtension?: any
  timeout?: any
  readBigInts?: any
  returnArrays?: any
  allowBareNamedParameters?: any
  allowUnknownNamedParameters?: any
  defensive?: any
  limits?: DatabaseLimits | undefined
}

export interface PrepareOptions {
  returnArrays?: any
  readBigInts?: any
  allowBareNamedParameters?: any
  allowUnknownNamedParameters?: any
  persistent?: any
}

export interface FunctionOptions {
  useBigIntArguments?: any
  varargs?: any
  deterministic?: any
  directOnly?: any
}

export interface AggregateOptions {
  start: any
  step: (accumulator: any, ...args: any[]) => any
  result?: ((accumulator: any) => any) | undefined
  inverse?: ((accumulator: any, ...args: any[]) => any) | undefined
  useBigIntArguments?: any
  varargs?: any
  directOnly?: any
}

export interface ModuleColumn {
  name: string
  type: string
  hidden?: any
}

export interface ModuleOptions {
  columns: ModuleColumn[]
  rows: (...parameters: any[]) => any
  directOnly?: any
  useBigIntArguments?: any
}

export interface BackupProgress {
  totalPages: number
  remainingPages: number
}

export interface BackupOptions {
  source?: any
  target?: any
  rate?: any
  progress?: ((progress: BackupProgress) => void) | undefined
}

export interface CreateSessionOptions {
  table?: any
  db?: any
}

export interface ApplyChangesetOptions {
  filter?: ((tableName: string) => any) | undefined
  onConflict?: ((conflictType: number) => any) | undefined
}

export interface DeserializeOptions {
  dbName?: any
}

export interface StatementResultingChanges {
  changes: any
  lastInsertRowid: any
}

export interface StatementColumnMetadata {
  column: string | null
  database: string | null
  name: string
  table: string | null
  type: string | null
}

export type AuthorizerCallback = (
  actionCode: number,
  arg1: string | null,
  arg2: string | null,
  dbName: string | null,
  triggerOrView: string | null
) => any

interface DatabaseUrl {
  readonly href: string
}

function hrefOf(path: any): any {
  return typeof path === 'object' && path !== null ? path.href : undefined
}

const databaseBrand: any = 'node:sqlite'
const databaseGetters: any = {
  isOpen: (database: any) => __gea_node_sqlite_isOpen(handleOf(database)),
  isTransaction: (database: any) => __gea_node_sqlite_isTransaction(handleOf(database)),
  limits: (database: any) => limitsFor(database)
}
const tagStoreGetters: any = {
  capacity: (store: any) => __gea_node_sqlite_tagCapacity(storeHandleOf(store)),
  db: (store: any) => storeDatabaseOf(store),
  size: (store: any) => __gea_node_sqlite_tagSize(storeHandleOf(store))
}
const statementGetters: any = {
  sourceSQL: (statement: any) => __gea_node_sqlite_sourceSql(statementHandleOf(statement)),
  expandedSQL: (statement: any) => __gea_node_sqlite_expandedSql(statementHandleOf(statement))
}

declare function __gea_node_sqlite_createDatabase(args: any[], href: any): any
declare function __gea_node_sqlite_intercept(target: any, handler: any): any
declare function __gea_node_sqlite_describe(value: any, getters: any, brand: any): void
declare function __gea_node_sqlite_openDatabase(database: any): void
declare function __gea_node_sqlite_closeDatabase(database: any): void
declare function __gea_node_sqlite_disposeDatabase(database: any): void
declare function __gea_node_sqlite_isOpen(database: any): boolean
declare function __gea_node_sqlite_isTransaction(database: any): boolean
declare function __gea_node_sqlite_prepare(database: any, args: any[]): any
declare function __gea_node_sqlite_execute(database: any, args: any[]): void
declare function __gea_node_sqlite_location(database: any, name: any): any
declare function __gea_node_sqlite_serialize(database: any, name: any): any
declare function __gea_node_sqlite_deserialize(database: any, args: any[]): void
declare function __gea_node_sqlite_enableDefensive(database: any, active: any): void
declare function __gea_node_sqlite_enableLoadExtension(database: any, allow: any): void
declare function __gea_node_sqlite_loadExtension(database: any, path: any, entryPoint: any): void
declare function __gea_node_sqlite_setAuthorizer(database: any, callback: any): void
declare function __gea_node_sqlite_limit(database: any, index: number): number
declare function __gea_node_sqlite_setLimit(database: any, index: number, value: any): void
declare function __gea_node_sqlite_defineFunction(database: any, args: any[]): void
declare function __gea_node_sqlite_defineAggregate(database: any, args: any[]): void
declare function __gea_node_sqlite_createModule(database: any, args: any[]): void
declare function __gea_node_sqlite_prepareBackup(database: any, args: any[], href: any): any
declare function __gea_node_sqlite_startBackup(backup: any): void
declare function __gea_node_sqlite_stepBackup(backup: any): any
declare function __gea_node_sqlite_backupProgress(backup: any): any
declare function __gea_node_sqlite_finishBackup(backup: any): void
declare function __gea_node_sqlite_all(statement: any, parameters: any[]): any
declare function __gea_node_sqlite_get(statement: any, parameters: any[]): any
declare function __gea_node_sqlite_run(statement: any, parameters: any[]): any
declare function __gea_node_sqlite_iterate(statement: any, database: any, parameters: any[]): any
declare function __gea_node_sqlite_columns(statement: any): any
declare function __gea_node_sqlite_sourceSql(statement: any): string
declare function __gea_node_sqlite_expandedSql(statement: any): string
declare function __gea_node_sqlite_stat(statement: any, counter: any): number
declare function __gea_node_sqlite_resetStats(statement: any): void
declare function __gea_node_sqlite_setBareNames(statement: any, enabled: any): void
declare function __gea_node_sqlite_setUnknownNames(statement: any, enabled: any): void
declare function __gea_node_sqlite_setReadBigInts(statement: any, enabled: any): void
declare function __gea_node_sqlite_setReturnArrays(statement: any, enabled: any): void
declare function __gea_node_sqlite_closeStatement(statement: any): void
declare function __gea_node_sqlite_disposeStatement(statement: any): void
declare function __gea_node_sqlite_createTagStore(database: any, capacity: any): any
declare function __gea_node_sqlite_tagAll(store: any, strings: any, parameters: any[]): any
declare function __gea_node_sqlite_tagGet(store: any, strings: any, parameters: any[]): any
declare function __gea_node_sqlite_tagRun(store: any, strings: any, parameters: any[]): any
declare function __gea_node_sqlite_tagIterate(store: any, database: any, strings: any, parameters: any[]): any
declare function __gea_node_sqlite_tagSize(store: any): number
declare function __gea_node_sqlite_tagCapacity(store: any): number
declare function __gea_node_sqlite_tagClear(store: any): void
declare function __gea_node_sqlite_createSession(database: any, args: any[]): any
declare function __gea_node_sqlite_changeset(session: any): any
declare function __gea_node_sqlite_patchset(session: any): any
declare function __gea_node_sqlite_closeSession(session: any): void
declare function __gea_node_sqlite_disposeSession(session: any): void
declare function __gea_node_sqlite_applyChangeset(database: any, args: any[]): boolean
declare function __gea_node_sqlite_installTracePublisher(publish: (sql: string, database: any, duration: number) => void): void
declare function __gea_node_sqlite_installStatementAnnouncer(announce: (database: any) => void): void
declare function __gea_node_sqlite_traceNext(handle: any, database: any): void

const queryChannel = channel('sqlite.db.query')

__gea_node_sqlite_installTracePublisher((sql, database, duration) => {
  const message: any = Object.create(null)
  message.sql = sql
  message.database = database
  message.duration = duration
  queryChannel.publish(message)
})

let handleOf: (database: Database) => any
let limitsFor: (database: Database) => any
let statementHandleOf: (statement: Statement) => any
let storeHandleOf: (store: SQLTagStore) => any
let storeDatabaseOf: (store: SQLTagStore) => Database

function traceNext(database: Database): void {
  __gea_node_sqlite_traceNext(handleOf(database), database)
}

__gea_node_sqlite_installStatementAnnouncer((database) => {
  if (queryChannel.hasSubscribers) traceNext(database as Database)
})

const construction = Symbol('construction')

function requireConstruction(key: unknown): void {
  if (key === construction) return
  const error = new Error('Illegal constructor') as Error & { code?: string }
  error.code = 'ERR_ILLEGAL_CONSTRUCTOR'
  throw error
}

const limitNames = ['length', 'sqlLength', 'column', 'exprDepth', 'compoundSelect', 'vdbeOp', 'functionArg', 'attach', 'likePatternLength', 'variableNumber', 'triggerDepth']

function limitPosition(name: any): number {
  return typeof name === 'string' ? limitNames.indexOf(name) : -1
}

function limitsOf(handle: any): any {
  const target: any = {}
  for (const name of limitNames) target[name] = 0
  const handler: any = {
    get(held: any, name: any): any {
      const position = limitPosition(name)
      return position < 0 ? held[name] : __gea_node_sqlite_limit(handle, position)
    },
    set(held: any, name: any, value: any): boolean {
      const position = limitPosition(name)
      if (position < 0) held[name] = value
      else __gea_node_sqlite_setLimit(handle, position, value)
      return true
    },
    getOwnPropertyDescriptor(held: any, name: any): any {
      const position = limitPosition(name)
      if (position < 0) return Object.getOwnPropertyDescriptor(held, name)
      return { value: __gea_node_sqlite_limit(handle, position), writable: true, enumerable: true, configurable: true }
    }
  }
  return __gea_node_sqlite_intercept(target, handler)
}

export class Statement {
  #database: Database
  #handle: any

  static {
    statementHandleOf = (statement) => statement.#handle
  }

  constructor(key?: unknown, database?: unknown, handle?: any) {
    requireConstruction(key)
    this.#database = database as Database
    this.#handle = handle
    __gea_node_sqlite_describe(this, statementGetters, undefined)
  }

  get sourceSQL(): string {
    return __gea_node_sqlite_sourceSql(this.#handle)
  }

  get expandedSQL(): string {
    return __gea_node_sqlite_expandedSql(this.#handle)
  }

  all(...parameters: any[]): any[] {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_all(this.#handle, parameters)
  }

  get(...parameters: any[]): any {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_get(this.#handle, parameters)
  }

  run(...parameters: any[]): any {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_run(this.#handle, parameters)
  }

  iterate(...parameters: any[]): any {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_iterate(this.#handle, this.#database, parameters)
  }

  columns(): any[] {
    return __gea_node_sqlite_columns(this.#handle)
  }

  stat(counter: any): number {
    return __gea_node_sqlite_stat(this.#handle, counter)
  }

  resetStats(): void {
    __gea_node_sqlite_resetStats(this.#handle)
  }

  setAllowBareNamedParameters(enabled: any): void {
    __gea_node_sqlite_setBareNames(this.#handle, enabled)
  }

  setAllowUnknownNamedParameters(enabled: any): void {
    __gea_node_sqlite_setUnknownNames(this.#handle, enabled)
  }

  setReadBigInts(enabled: any): void {
    __gea_node_sqlite_setReadBigInts(this.#handle, enabled)
  }

  setReturnArrays(enabled: any): void {
    __gea_node_sqlite_setReturnArrays(this.#handle, enabled)
  }

  close(): void {
    __gea_node_sqlite_closeStatement(this.#handle)
  }

  [Symbol.dispose](): void {
    __gea_node_sqlite_disposeStatement(this.#handle)
  }
}

class SQLTagStore {
  #database: Database
  #handle: any

  static {
    storeHandleOf = (store) => store.#handle
    storeDatabaseOf = (store) => store.#database
  }

  constructor(key?: unknown, database?: unknown, handle?: any) {
    requireConstruction(key)
    this.#database = database as Database
    this.#handle = handle
    __gea_node_sqlite_describe(this, tagStoreGetters, undefined)
  }

  get db(): Database {
    return this.#database
  }

  get capacity(): number {
    return __gea_node_sqlite_tagCapacity(this.#handle)
  }

  get size(): number {
    return __gea_node_sqlite_tagSize(this.#handle)
  }

  all(strings: TemplateStringsArray, ...parameters: any[]): any[]
  all(strings: any, ...parameters: any[]): any[] {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_tagAll(this.#handle, strings, parameters)
  }

  get(strings: TemplateStringsArray, ...parameters: any[]): any
  get(strings: any, ...parameters: any[]): any {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_tagGet(this.#handle, strings, parameters)
  }

  run(strings: TemplateStringsArray, ...parameters: any[]): any
  run(strings: any, ...parameters: any[]): any {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_tagRun(this.#handle, strings, parameters)
  }

  iterate(strings: TemplateStringsArray, ...parameters: any[]): any
  iterate(strings: any, ...parameters: any[]): any {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_tagIterate(this.#handle, this.#database, strings, parameters)
  }

  clear(): void {
    __gea_node_sqlite_tagClear(this.#handle)
  }
}

export class Session {
  #database: Database
  #handle: any

  constructor(key?: unknown, database?: unknown, handle?: any) {
    requireConstruction(key)
    this.#database = database as Database
    this.#handle = handle
  }

  changeset(): Uint8Array {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_changeset(this.#handle)
  }

  patchset(): Uint8Array {
    if (queryChannel.hasSubscribers) traceNext(this.#database)
    return __gea_node_sqlite_patchset(this.#handle)
  }

  close(): void {
    __gea_node_sqlite_closeSession(this.#handle)
  }

  [Symbol.dispose](): void {
    __gea_node_sqlite_disposeSession(this.#handle)
  }
}

export class Database {
  #handle: any
  #limits: any

  static {
    handleOf = (database) => database.#handle
    limitsFor = (database) => {
      if (database.#limits === undefined) database.#limits = limitsOf(database.#handle)
      return database.#limits
    }
  }

  constructor(path: string | Uint8Array | DatabaseUrl, options?: DatabaseSyncOptions)
  constructor(...args: any[]) {
    this.#handle = __gea_node_sqlite_createDatabase(args, hrefOf(args[0]))
    __gea_node_sqlite_describe(this, databaseGetters, databaseBrand)
  }

  get isOpen(): boolean {
    return __gea_node_sqlite_isOpen(this.#handle)
  }

  get isTransaction(): boolean {
    return __gea_node_sqlite_isTransaction(this.#handle)
  }

  get limits(): any {
    return limitsFor(this)
  }

  open(): void {
    __gea_node_sqlite_openDatabase(this.#handle)
  }

  close(): void {
    __gea_node_sqlite_closeDatabase(this.#handle)
  }

  [Symbol.dispose](): void {
    __gea_node_sqlite_disposeDatabase(this.#handle)
  }

  prepare(sql: string, options?: PrepareOptions): Statement
  prepare(...args: any[]): Statement {
    return new Statement(construction, this, __gea_node_sqlite_prepare(this.#handle, args))
  }

  exec(sql: string): void
  exec(...args: any[]): void {
    if (queryChannel.hasSubscribers) traceNext(this)
    __gea_node_sqlite_execute(this.#handle, args)
  }

  function(name: string, callback: (...args: any[]) => any): void
  function(name: string, options: FunctionOptions, callback: (...args: any[]) => any): void
  function(...args: any[]): void {
    __gea_node_sqlite_defineFunction(this.#handle, args)
  }

  aggregate(name: string, options: AggregateOptions): void
  aggregate(...args: any[]): void {
    __gea_node_sqlite_defineAggregate(this.#handle, args)
  }

  createModule(name: string, options: ModuleOptions): void
  createModule(...args: any[]): void {
    __gea_node_sqlite_createModule(this.#handle, args)
  }

  createTagStore(maxSize?: any): SQLTagStore {
    return new SQLTagStore(construction, this, __gea_node_sqlite_createTagStore(this.#handle, maxSize))
  }

  createSession(options?: CreateSessionOptions): Session
  createSession(...args: any[]): Session {
    return new Session(construction, this, __gea_node_sqlite_createSession(this.#handle, args))
  }

  applyChangeset(changeset: Uint8Array, options?: ApplyChangesetOptions): boolean
  applyChangeset(...args: any[]): boolean {
    if (queryChannel.hasSubscribers) traceNext(this)
    return __gea_node_sqlite_applyChangeset(this.#handle, args)
  }

  setAuthorizer(callback: AuthorizerCallback | null): void
  setAuthorizer(...args: any[]): void {
    __gea_node_sqlite_setAuthorizer(this.#handle, args[0])
  }

  location(dbName?: any): string | null {
    return __gea_node_sqlite_location(this.#handle, dbName)
  }

  serialize(dbName?: any): Uint8Array {
    return __gea_node_sqlite_serialize(this.#handle, dbName)
  }

  deserialize(buffer: Uint8Array, options?: DeserializeOptions): void
  deserialize(...args: any[]): void {
    __gea_node_sqlite_deserialize(this.#handle, args)
  }

  enableLoadExtension(allow: any): void {
    __gea_node_sqlite_enableLoadExtension(this.#handle, allow)
  }

  enableDefensive(active: any): void {
    __gea_node_sqlite_enableDefensive(this.#handle, active)
  }

  loadExtension(path: any, entryPoint?: any): void {
    __gea_node_sqlite_loadExtension(this.#handle, path, entryPoint)
  }
}

export { Database as DatabaseSync, Statement as StatementSync }
export type { SQLTagStore }

function requireDatabase(value: any): Database {
  if (value instanceof Database) return value
  const error = new TypeError('The "sourceDb" argument must be an instance of Database.') as TypeError & { code?: string }
  error.code = 'ERR_INVALID_ARG_TYPE'
  throw error
}

export function backup(sourceDb: Database, path: string | Uint8Array | DatabaseUrl, options?: BackupOptions): Promise<number>
export function backup(sourceDb: any, path: any, ...options: any[]): Promise<number> {
  const job = __gea_node_sqlite_prepareBackup(handleOf(requireDatabase(sourceDb)), [sourceDb, path, ...options], hrefOf(path))
  const progress = __gea_node_sqlite_backupProgress(job) as ((progress: BackupProgress) => void) | undefined
  return new Promise<number>((resolve, reject) => {
    const step = (): void => {
      try {
        const pages = __gea_node_sqlite_stepBackup(job)
        if (pages !== undefined) {
          const totalPages: number = pages[0]
          const remainingPages: number = pages[1]
          if (remainingPages === 0) {
            __gea_node_sqlite_finishBackup(job)
            resolve(totalPages)
            return
          }
          if (progress !== undefined) progress({ totalPages, remainingPages })
        }
        setTimeout(step, 0)
      } catch (error) {
        __gea_node_sqlite_finishBackup(job)
        reject(error)
      }
    }
    __gea_node_sqlite_startBackup(job)
    setTimeout(step, 0)
  })
}

export const constants = Object.freeze({
  SQLITE_CHANGESET_OMIT: 0,
  SQLITE_CHANGESET_REPLACE: 1,
  SQLITE_CHANGESET_ABORT: 2,
  SQLITE_CHANGESET_DATA: 1,
  SQLITE_CHANGESET_NOTFOUND: 2,
  SQLITE_CHANGESET_CONFLICT: 3,
  SQLITE_CHANGESET_CONSTRAINT: 4,
  SQLITE_CHANGESET_FOREIGN_KEY: 5,
  SQLITE_OK: 0,
  SQLITE_DENY: 1,
  SQLITE_IGNORE: 2,
  SQLITE_CREATE_INDEX: 1,
  SQLITE_CREATE_TABLE: 2,
  SQLITE_CREATE_TEMP_INDEX: 3,
  SQLITE_CREATE_TEMP_TABLE: 4,
  SQLITE_CREATE_TEMP_TRIGGER: 5,
  SQLITE_CREATE_TEMP_VIEW: 6,
  SQLITE_CREATE_TRIGGER: 7,
  SQLITE_CREATE_VIEW: 8,
  SQLITE_DELETE: 9,
  SQLITE_DROP_INDEX: 10,
  SQLITE_DROP_TABLE: 11,
  SQLITE_DROP_TEMP_INDEX: 12,
  SQLITE_DROP_TEMP_TABLE: 13,
  SQLITE_DROP_TEMP_TRIGGER: 14,
  SQLITE_DROP_TEMP_VIEW: 15,
  SQLITE_DROP_TRIGGER: 16,
  SQLITE_DROP_VIEW: 17,
  SQLITE_INSERT: 18,
  SQLITE_PRAGMA: 19,
  SQLITE_READ: 20,
  SQLITE_SELECT: 21,
  SQLITE_TRANSACTION: 22,
  SQLITE_UPDATE: 23,
  SQLITE_ATTACH: 24,
  SQLITE_DETACH: 25,
  SQLITE_ALTER_TABLE: 26,
  SQLITE_REINDEX: 27,
  SQLITE_ANALYZE: 28,
  SQLITE_CREATE_VTABLE: 29,
  SQLITE_DROP_VTABLE: 30,
  SQLITE_FUNCTION: 31,
  SQLITE_SAVEPOINT: 32,
  SQLITE_COPY: 0,
  SQLITE_RECURSIVE: 33
})

export default { Database, DatabaseSync: Database, Statement, StatementSync: Statement, Session, constants, backup }
