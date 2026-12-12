// Share the same WHATWG classes between global URLs, node:url and the
// connection-string parser. The generated inventory facade has no implementation.
import { URL } from './whatwg-url'
export { URL, URLSearchParams } from './whatwg-url'

/** @gea-host-inert */
declare function __gea_node_platform(): string

// Preserve explicit failures for the Node URL APIs not implemented by this target.
export {
  domainToASCII,
  domainToUnicode,
  fileURLToPathBuffer,
  format,
  parse,
  resolve,
  URLPattern,
  urlToHttpOptions
} from './generated/facades/url'

// node's `fileURLToPath`: a `file:` URL to a platform path. On Windows
// `file:///C:/a/b` is `C:\a\b` and a URL with a host names a UNC share.
export function fileURLToPath(url: string | URL): string {
  const parsed = typeof url === 'string' ? new URL(url) : url
  if (parsed.protocol !== 'file:') throw new TypeError('The URL must be of scheme file')
  if (__gea_node_platform() === 'win32') {
    if (/%2f|%5c/i.test(parsed.pathname)) throw new TypeError('File URL path must not include encoded \\ or / characters')
    const pathname = decodeURIComponent(parsed.pathname.replace(/\//g, '\\'))
    if (parsed.hostname !== '' && parsed.hostname !== 'localhost') return `\\\\${parsed.hostname}${pathname}`
    const letter = pathname.charCodeAt(1) | 0x20
    if (pathname.length < 3 || letter < 97 || letter > 122 || pathname.charAt(2) !== ':') throw new TypeError('File URL path must be absolute')
    return pathname.slice(1)
  }
  if (parsed.hostname !== '' && parsed.hostname !== 'localhost') throw new TypeError('File URL host must be "localhost" or empty')
  if (/%2f/i.test(parsed.pathname)) throw new TypeError('File URL path must not include encoded / characters')
  return decodeURIComponent(parsed.pathname)
}

const encodePathChars = (path: string): string =>
  path
    .replace(/%/g, '%25')
    // node's own URL serializer encodes a space in a path; this target's
    // WHATWG URL keeps it literal, so the path is encoded here.
    .replace(/ /g, '%20')
    .replace(/\\/g, '%5C')
    .replace(/\n/g, '%0A')
    .replace(/\r/g, '%0D')
    .replace(/\t/g, '%09')
    .replace(/#/g, '%23')
    .replace(/\?/g, '%3F')

// node's `pathToFileURL`: an absolute (or cwd-relative) platform path to a
// `file:` URL, percent-encoding the characters a URL path cannot carry.
export function pathToFileURL(path: string): URL {
  let resolved = path
  if (__gea_node_platform() === 'win32') {
    resolved = resolved.replace(/\\/g, '/')
    if (resolved.startsWith('//')) {
      const slash = resolved.indexOf('/', 2)
      const host = slash < 0 ? resolved.slice(2) : resolved.slice(2, slash)
      const rest = slash < 0 ? '/' : resolved.slice(slash)
      return new URL(`file://${host}${encodePathChars(rest)}`)
    }
    // Joined from an array: a template that prepends to the variable it assigns
    // is built in place by the compiler and loses the old value.
    if (!/^[A-Za-z]:\//.test(resolved)) resolved = [process.cwd().replace(/\\/g, '/'), resolved].join('/')
    return new URL(`file:///${encodePathChars(resolved)}`)
  }
  // Joined from an array: a template that prepends to the variable it assigns
  // is built in place by the compiler and loses the old value.
  if (!resolved.startsWith('/')) resolved = [process.cwd(), resolved].join('/')
  return new URL(`file://${encodePathChars(resolved)}`)
}
