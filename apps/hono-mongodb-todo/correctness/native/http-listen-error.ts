// node:http Server.listen on a port another socket holds: the server emits
// 'error' with node's EADDRINUSE system error and never 'listening'. The failed
// server owns no listener: its address() is null, close() reports
// ERR_SERVER_NOT_RUNNING, and the server already listening on another port
// keeps answering. Printed so the compiled program's stdout can be compared
// byte for byte with `node` running this same file
// (`scripts/test-http-listen-error.mjs`).

import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createConnection, createServer as createNetServer } from 'node:net'

interface SystemError extends Error {
  code?: string
  errno?: number
  syscall?: string
  address?: string
  port?: number
}

const busyPort = 3931
const freePort = 3932

const answer = (_req: IncomingMessage, res: ServerResponse): void => {
  res.end()
}

const free = createHttpServer(answer)
const blocker = createNetServer()

const get = (port: number, done: (status: number | undefined) => void): void => {
  let reply = ''
  const socket = createConnection(port, '127.0.0.1', () => {
    socket.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n')
  })
  socket.setEncoding('utf8')
  socket.on('data', (chunk: string) => {
    reply += chunk
  })
  socket.on('error', () => done(undefined))
  socket.on('end', () => done(Number(reply.slice(9, 12))))
}

const onBlocked = (): void => {
  const busy = createHttpServer(answer)
  busy.on('listening', () => console.log('busy: listening'))
  busy.on('error', (raw: Error) => {
    const error = raw as SystemError
    console.log(`busy: error ${error.code} ${error.errno} ${error.syscall} ${error.address} ${error.port} listening=${busy.listening}`)
    console.log(`busy: ${error.message}`)
    console.log(`busy: address ${JSON.stringify(busy.address())}`)
    busy.close((closeError?: Error) => {
      const failure = closeError as SystemError | undefined
      console.log(`busy: close ${failure?.code} ${failure?.message}`)
      get(freePort, (status: number | undefined) => {
        console.log(`free: answers ${status} after busy.close`)
        blocker.close()
        free.close((freeError?: Error) => console.log(`free: close ${freeError === undefined}`))
      })
    })
  })
  busy.listen(busyPort)
}

free.listen(freePort, () => {
  console.log(`free: listening=${free.listening}`)
  blocker.listen(busyPort, onBlocked)
})
