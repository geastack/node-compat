import * as net from 'node:net'

const total = 300000

const server = net.createServer((connection: net.Socket) => {
  connection.on('error', () => {})
  connection.end(Buffer.alloc(total))
})

const resetting = net.createServer((connection: net.Socket) => {
  connection.on('error', () => {})
  connection.write(Buffer.alloc(total))
  setTimeout(() => connection.resetAndDestroy(), 200)
})

const pausedThroughReset = (port: number, next: () => void): void => {
  const socket = net.createConnection(port, '127.0.0.1')
  let bytes = 0
  let closes = 0
  let paused = false
  socket.on('data', (chunk: Buffer) => {
    bytes += chunk.length
    if (paused) return
    paused = true
    socket.pause()
  })
  socket.on('error', (error: Error) => {
    console.log(`reset error ${(error as NodeJS.ErrnoException).code} destroyed=${socket.destroyed}`)
  })
  socket.on('close', () => {
    closes += 1
    console.log(`reset close destroyed=${socket.destroyed} all=${bytes === total}`)
    setTimeout(() => {
      console.log(`reset closes ${closes}`)
      next()
    }, 300)
  })
  setTimeout(() => socket.write('x'), 400)
}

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

const pausedAgainWhileDraining = (port: number, next: () => void): void => {
  const socket = net.createConnection(port, '127.0.0.1')
  let bytes = 0
  let pauses = 0
  let ended = false
  socket.on('error', () => {})
  socket.once('connect', () => {
    socket.pause()
    setTimeout(() => socket.resume(), 300)
  })
  socket.on('data', (chunk: Buffer) => {
    bytes += chunk.length
    if (pauses === 2) return
    pauses += 1
    socket.pause()
    setTimeout(() => {
      console.log(`repaused ${pauses}: ended=${ended} all=${bytes === total}`)
      socket.resume()
    }, 300)
  })
  socket.on('end', () => {
    ended = true
    console.log(`repaused end: all=${bytes === total}`)
  })
  socket.on('close', () => {
    console.log(`repaused close: ended=${ended}`)
    next()
  })
}

const resumedByItsEndListener = (port: number, next: () => void): void => {
  const socket = net.createConnection(port, '127.0.0.1')
  let paused = false
  socket.on('error', () => {})
  socket.once('connect', () => {
    socket.end()
    socket.pause()
    setTimeout(() => socket.resume(), 300)
  })
  socket.on('data', () => {
    if (paused) return
    paused = true
    socket.pause()
    setTimeout(() => socket.resume(), 300)
  })
  socket.on('end', () => {
    console.log('nested first end')
    socket.resume()
  })
  socket.on('end', () => console.log('nested second end'))
  socket.on('close', () => {
    console.log('nested close')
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
        () =>
          resetting.listen(0, '127.0.0.1', () => {
            const resettingAddress = resetting.address()
            const resettingPort = typeof resettingAddress === 'object' && resettingAddress !== null ? resettingAddress.port : 0
            pausedThroughReset(resettingPort, () => {
              resetting.close()
              pausedAgainWhileDraining(port, () => resumedByItsEndListener(port, () => server.close()))
            })
          })
      )
  )
})
