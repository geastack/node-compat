import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

const attempt = (): void => {
  const server = createServer((_req: IncomingMessage, res: ServerResponse) => {
    res.end()
  })
  try {
    server.listen(3934, () => {
      throw new Error('listening handler failed')
    })
  } catch (error) {
    console.log(`caught ${(error as Error).message}`)
  }
}
attempt()
setTimeout(() => console.log('timer ran'), 50)
