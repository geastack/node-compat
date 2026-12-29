import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createConnection } from 'node:net'

const port = 3933
const names = ['first', 'second']

const start = async (): Promise<void> => {
  await Promise.resolve()
  let served = 0
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const name = names[served] ?? 'extra'
    served += 1
    if (served === 1) server.close(() => console.log('server closed'))
    setTimeout(() => {
      res.setHeader('x-name', name)
      res.end(`${name} ${req.url}`)
    }, 50)
  })
  server.listen(port, () => {
    let reply = ''
    const socket = createConnection(port, '127.0.0.1', () => {
      socket.write('GET /a HTTP/1.1\r\nHost: x\r\n\r\nGET /b HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')
    })
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      reply += chunk
    })
    socket.on('close', () => {
      console.log(`first answered ${reply.includes('first /a')}`)
      console.log(`second answered ${reply.includes('second /b')}`)
    })
  })
}

await start()
