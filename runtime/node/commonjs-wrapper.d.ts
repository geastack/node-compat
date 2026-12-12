// The declaration identity of Node's CommonJS wrapper parameters.
//
// This file is deliberately owned by the node-compat host, not by a caller's
// project or an ambient @types package. geatsc verifies that every admitted
// wrapper Symbol has its complete declaration set here before it gives the
// name module-record semantics.
export {}

declare global {
  namespace NodeJS {
    // The global `require` below is typed separately: static calls on that
    // binding are authenticated and lower to CommonJS module records. A value
    // of THIS type is what `createRequire` hands out (`runtime/node/module.ts`),
    // carried as the host handle `gea::node::ModuleRequire` so `resolve` is a
    // host member rather than own data on a native Function (see the plugin).
    interface Require {
      (specifier: string): any
      /** node's `require.resolve`: the file a specifier names, without loading it. */
      /** @gea-host-no-property-writes */
      resolve(specifier: string): string
    }
  }

  var require: (specifier: string) => any
  var exports: any
  var module: { exports: any }
}
