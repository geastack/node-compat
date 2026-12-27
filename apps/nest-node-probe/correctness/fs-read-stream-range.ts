import { createReadStream, type ReadStream, type ReadStreamOptions } from 'node:fs'

interface RangeCase {
  label: string
  file: string | URL
  options: ReadStreamOptions
}

const directory = 'apps/nest-node-probe/dist/fs-read-stream-range.fixtures'
const small = directory + '/small.bin'
const sparse = directory + '/sparse.bin'
const marker = 768 * 1024 * 1024

const cases: RangeCase[] = [
  { label: 'whole', file: small, options: {} },
  { label: 'start only', file: small, options: { start: 10 } },
  { label: 'start and end', file: small, options: { start: 10, end: 19 } },
  { label: 'end only', file: small, options: { end: 0 } },
  { label: 'single byte', file: small, options: { start: 5, end: 5 } },
  { label: 'end past eof', file: small, options: { start: 1000, end: 5000 } },
  { label: 'start past eof', file: small, options: { start: 2000 } },
  { label: 'start at eof', file: small, options: { start: 1024, end: 2000 } },
  { label: 'file url range', file: new URL(`file://${process.cwd()}/${small}`), options: { start: 250, end: 261 } },
  { label: 'sparse marker', file: sparse, options: { start: marker, end: marker + 11 } },
  { label: 'sparse tail', file: sparse, options: { start: 1024 * 1024 * 1024 - 4 } },
  { label: 'fifo end only', file: directory + '/end-only.fifo', options: { end: 2 } },
  { label: 'fifo start and end', file: directory + '/start-and-end.fifo', options: { start: 0, end: 2 } },
  { label: 'end infinity', file: small, options: { start: 1020, end: Infinity } },
  { label: 'end past safe integer', file: small, options: { start: 0, end: 2 ** 64 } },
  { label: 'start past safe integer', file: small, options: { start: 2 ** 53 } },
  { label: 'negative end', file: small, options: { end: -1 } },
  { label: 'fractional start', file: small, options: { start: 1.5 } },
  { label: 'start after end', file: small, options: { start: 5, end: 2 } }
]

function readRange(range: RangeCase): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let stream: ReadStream
    try {
      stream = createReadStream(range.file, range.options)
    } catch (error) {
      resolve(`${range.label}: throws ${error instanceof Error ? error.message : String(error)}`)
      return
    }
    stream.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    stream.on('error', () => resolve(`${range.label}: error`))
    stream.on('end', () => {
      const bytes = Buffer.concat(chunks)
      resolve(`${range.label}: ${bytes.length} ${bytes.subarray(0, 16).toString('hex')}`)
    })
  })
}

async function main(): Promise<void> {
  for (const range of cases) console.log(await readRange(range))
  console.log(await readRange({ label: 'missing', file: directory + '/missing.bin', options: { start: 1, end: 2 } }))
}

main()
