import * as net from 'node:net'

const total = 300000

const server = net.createServer((connection: net.Socket) => {
  connection.on('error', () => {})
  connection.end(Buffer.alloc(total))
})

const pauseAfterFirstChunk = (port: number, label: string, settle: (socket: net.Socket) => void, next: () => void): void => {
  const socket = net.createConnection(port, '127.0.0.1')
  let bytes = 0
  let ended = false
  let closed = false
  let paused = false
  let bytesWhenSettled = -1
  socket.on('error', () => {})
  socket.once('connect', () => {
    socket.pause()
    setTimeout(() => socket.resume(), 300)
  })
  socket.on('data', (chunk: Buffer) => {
    bytes += chunk.length
    if (paused) return
    paused = true
    socket.pause()
    setTimeout(() => {
      console.log(`${label} paused: ended=${ended} closed=${closed} all=${bytes === total}`)
      bytesWhenSettled = bytes
      settle(socket)
    }, 300)
  })
  socket.on('end', () => {
    ended = true
    console.log(`${label} end: all=${bytes === total}`)
  })
  socket.on('close', () => {
    closed = true
    console.log(`${label} close: ended=${ended} all=${bytes === total} grew=${bytes > bytesWhenSettled}`)
    next()
  })
}

server.listen(0, '127.0.0.1', () => {
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  pauseAfterFirstChunk(
    port,
    'resumed',
    (socket) => socket.resume(),
    () =>
      pauseAfterFirstChunk(
        port,
        'destroyed',
        (socket) => socket.destroy(),
        () => server.close()
      )
  )
})
