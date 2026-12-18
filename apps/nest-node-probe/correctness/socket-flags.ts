import * as net from 'node:net'

const show = (label: string, socket: net.Socket): void => {
  console.log(`${label} readyState=${socket.readyState} readable=${socket.readable} writable=${socket.writable}`)
}

const server = net.createServer((connection: net.Socket) => {
  connection.on('error', () => {})
  connection.end()
})

const endWhileConnecting = (port: number): void => {
  const socket = net.createConnection(port, '127.0.0.1')
  socket.on('error', () => {})
  socket.end()
  show('end while connecting', socket)
  socket.on('connect', () => show('connected after end', socket))
  socket.on('close', () => {
    show('closed after end', socket)
    server.close(() => refused(port))
  })
  socket.resume()
}

const refused = (port: number): void => {
  const socket = net.createConnection(port, '127.0.0.1')
  socket.on('error', () => show('refused error', socket))
  socket.on('close', () => {
    show('refused closed', socket)
    reset()
  })
}

const reset = (): void => {
  const resetting = net.createServer((connection: net.Socket) => {
    connection.on('error', () => {})
    setTimeout(() => connection.resetAndDestroy(), 50)
  })
  resetting.listen(0, '127.0.0.1', () => {
    const address = resetting.address()
    const port = typeof address === 'object' && address !== null ? address.port : 0
    const socket = net.createConnection(port, '127.0.0.1')
    socket.on('error', () => show('reset error', socket))
    socket.on('close', () => {
      show('reset closed', socket)
      resetting.close()
    })
    socket.resume()
  })
}

server.listen(0, '127.0.0.1', () => {
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  show('new', new net.Socket())
  const idle = new net.Socket()
  idle.on('finish', () => show('ended unconnected finish', idle))
  idle.end()
  show('ended unconnected', idle)
  const socket = net.createConnection(port, '127.0.0.1')
  socket.on('error', () => {})
  show('connecting', socket)
  socket.once('connect', () => show('connected', socket))
  socket.once('end', () => show('peer ended', socket))
  socket.once('close', () => {
    show('closed', socket)
    socket.connect(port, '127.0.0.1')
    show('reconnecting', socket)
    socket.once('connect', () => {
      show('reconnected', socket)
      socket.destroy()
      show('destroyed', socket)
      endWhileConnecting(port)
    })
  })
  socket.resume()
})
