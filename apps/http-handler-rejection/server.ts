import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { env } from 'node:process'

const sleep = (ms: number): Promise<void> =>
  new Promise<void>((resolve): void => {
    setTimeout(resolve, ms)
  })

const failing = async (): Promise<void> => {
  await sleep(1)
  throw new TypeError('handled by the program')
}

const server = createServer(async (req, res) => {
  if (req.url === '/after-early-hints') {
    res.writeEarlyHints({ link: '</style.css>; rel=preload' })
    throw new TypeError('after early hints')
  }
  if (req.url === '/before-await') throw new TypeError('before await')
  if (req.url === '/after-await') {
    await sleep(5)
    throw new TypeError('after await')
  }
  if (req.url === '/after-head') {
    res.writeHead(200, { 'content-type': 'text/plain' })
    throw new TypeError('after head')
  }
  if (req.url === '/mid-body') {
    res.write('partial')
    await sleep(5)
    throw new TypeError('mid body')
  }
  if (req.url === '/after-end') {
    res.end('ended')
    await sleep(5)
    throw new TypeError('after end')
  }
  if (req.url?.startsWith('/listener/')) return
  res.end('ok')
})

const typedResult = async (req: IncomingMessage, res: ServerResponse): Promise<number> => {
  await sleep(1)
  if (req.url === '/listener/typed-result') throw new TypeError('typed result')
  return res.statusCode
}
const optionalResult = (req: IncomingMessage, res: ServerResponse): Promise<void> | undefined => {
  if (req.url !== '/listener/optional-result') return undefined
  return sleep(1).then(() => {
    throw new TypeError(`optional result ${res.statusCode}`)
  })
}
server.on('request', typedResult)
server.on('request', optionalResult)
server.on('request', (req, res) => {
  if (req.url !== '/listener/handled-by-program') return Promise.resolve()
  const work = failing()
  work.catch(async () => {
    await sleep(20)
    res.statusCode = 503
    res.end('handled')
  })
  return work
})
server.on('request', async (req) => {
  if (req.url === '/listener/one-parameter') throw new TypeError('one parameter')
})
let path = ''
server.on('request', (req) => {
  path = req.url ?? ''
})
server.on('request', async () => {
  if (path === '/listener/no-parameter') throw new TypeError('no parameter')
})
server.on('request', (req, _res) => {
  if (req.url === '/listener/sync') throw new TypeError('sync')
})

const expressionBody = createServer((_req, res) => res.end('expression'))
if (env.EXPRESSION_BODY === '1') expressionBody.listen(Number(env.PORT ?? '3318'))
else server.listen(Number(env.PORT ?? '3318'))
