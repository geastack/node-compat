const ENCODE_CHARS_REGEXP = /(?:[^\x21\x23-\x3B\x3D\x3F-\x5F\x61-\x7A\x7C\x7E]+|%+(?![0-9A-Fa-f]{2})){1,1024}/g

const SURROGATE_REGEXP = /([\uD800-\uDBFF][\uDC00-\uDFFF])|[\uD800-\uDFFF]/g

export default function encodeUrl(url: string): string {
  return url
    .replace(SURROGATE_REGEXP, (_match: string, pair: string | undefined) => pair || '�')
    .replace(ENCODE_CHARS_REGEXP, (match: string) => encodeURI(match))
}
