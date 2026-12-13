// node:v8, the part a compiled program can reach: the startup-snapshot API that
// libraries probe through `process.getBuiltinModule('v8')` (bson's ObjectId
// asks whether a snapshot is being built). A native executable is never built
// into a V8 startup snapshot, so the answer is always "no", and the callbacks
// that only make sense while building one throw exactly as Node's do outside a
// snapshot build. getHeapStatistics and setFlagsFromString give the honest
// answers for a process with no V8 heap and no V8 flags. Everything else is the
// generated declaration facade.
//
// Every export is a const, function or class: the compiler publishes a
// builtin's namespace to `getBuiltinModule` only for such modules.

export * from './generated/facades/v8'

interface NotBuildingSnapshotError extends Error {
  code: string
}

function notBuildingSnapshot(): never {
  const error = new Error('Operation cannot be invoked when not building startup snapshot') as NotBuildingSnapshotError
  error.code = 'ERR_NOT_BUILDING_SNAPSHOT'
  throw error
}

interface StartupSnapshot {
  isBuildingSnapshot(): boolean
  addSerializeCallback(callback: (data?: unknown) => void, data?: unknown): void
  addDeserializeCallback(callback: (data?: unknown) => void, data?: unknown): void
  setDeserializeMainFunction(callback: (data?: unknown) => void, data?: unknown): void
}

// Node 24's isBuildingSnapshot() returns the number 0 outside a snapshot build;
// its declaration (and every library's use of it) is boolean, so the falsy
// value is spelled `false` here.
export const startupSnapshot: StartupSnapshot = {
  isBuildingSnapshot(): boolean {
    return false
  },
  addSerializeCallback(callback: (data?: unknown) => void, data?: unknown): void {
    void callback
    void data
    notBuildingSnapshot()
  },
  addDeserializeCallback(callback: (data?: unknown) => void, data?: unknown): void {
    void callback
    void data
    notBuildingSnapshot()
  },
  setDeserializeMainFunction(callback: (data?: unknown) => void, data?: unknown): void {
    void callback
    void data
    notBuildingSnapshot()
  }
}

interface HeapInfo {
  total_heap_size: number
  total_heap_size_executable: number
  total_physical_size: number
  total_available_size: number
  used_heap_size: number
  heap_size_limit: number
  malloced_memory: number
  peak_malloced_memory: number
  does_zap_garbage: number
  number_of_native_contexts: number
  number_of_detached_contexts: number
  total_global_handles_size: number
  used_global_handles_size: number
  external_memory: number
}

/**
 * node's `v8.getHeapStatistics()`. There is no collected heap, so the sizes are
 * zero and `heap_size_limit` is unbounded: a caller that scales its caches to
 * the limit sees the process as unconstrained, which it is.
 */
export function getHeapStatistics(): HeapInfo {
  return {
    total_heap_size: 0,
    total_heap_size_executable: 0,
    total_physical_size: 0,
    total_available_size: Number.MAX_SAFE_INTEGER,
    used_heap_size: 0,
    heap_size_limit: Number.MAX_SAFE_INTEGER,
    malloced_memory: 0,
    peak_malloced_memory: 0,
    does_zap_garbage: 0,
    number_of_native_contexts: 1,
    number_of_detached_contexts: 0,
    total_global_handles_size: 0,
    used_global_handles_size: 0,
    external_memory: 0
  }
}

/** node's `v8.setFlagsFromString()`: there is no engine here for a flag to configure. */
export function setFlagsFromString(flags: string): void {
  void flags
}
