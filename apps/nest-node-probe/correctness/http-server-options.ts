import { createServer, IncomingMessage, ServerResponse, type IncomingHttpHeaders, type ServerOptions } from 'node:http'
import type { Socket } from 'node:net'
import { env } from 'node:process'

class AppRequest extends IncomingMessage {
  params: { [name: string]: string } = {}
  readonly constructedWith: Socket
  readonly headersAtConstruction: IncomingHttpHeaders | undefined

  constructor(socket: Socket) {
    super(socket)
    this.constructedWith = socket
    if (env.PROBE_READS === 'headers') this.headersAtConstruction = this.headers
    if (env.PROBE_READS === 'rawHeaders') void this.rawHeaders
  }

  get path(): string {
    const url = this.url ?? '/'
    const query = url.indexOf('?')
    return query === -1 ? url : url.slice(0, query)
  }
}

class AppResponse<Request extends IncomingMessage = AppRequest> extends ServerResponse<Request> {
  readonly constructedWith: Request

  constructor(req: Request) {
    super(req)
    this.constructedWith = req
  }

  sendText(text: string): void {
    this.setHeader('content-type', 'text/plain; charset=utf-8')
    this.end(text)
  }
}

class PlainResponse extends ServerResponse {}
const plainOptions: ServerOptions = { ServerResponse: PlainResponse }

const server = createServer({ IncomingMessage: AppRequest, ServerResponse: AppResponse }, (incoming: IncomingMessage, outgoing: ServerResponse) => {
  const req = incoming as AppRequest
  const res = outgoing as AppResponse
  req.params = { path: req.path }
  const rawAt = req.rawHeaders.indexOf('X-Probe')
  const lines = [
    `request ${req instanceof AppRequest} ${req instanceof IncomingMessage}`,
    `response ${res instanceof AppResponse} ${res instanceof ServerResponse}`,
    `req ${res.req === req} ${res.req.params.path}`,
    `method ${req.method} url ${req.url ?? ''} path ${req.path}`,
    `headersSent ${res.headersSent}`,
    `plain ${plainOptions.ServerResponse === PlainResponse}`,
    `socket ${req.socket.writable} ${req.socket.readable} ${req.socket.destroyed} ${res.socket === req.socket}`,
    `header ${req.headers['x-probe']} raw ${req.rawHeaders[rawAt]}=${req.rawHeaders[rawAt + 1]} of ${req.rawHeaders.length}`,
    `kept ${req.headersAtConstruction === undefined || req.headersAtConstruction === req.headers}`,
    `constructed ${req.constructedWith === req.socket} ${res.constructedWith === req}`
  ]
  res.sendText(lines.join('\n') + '\n')
})

const PORT = Number(env.PORT ?? '3316')
server.listen(PORT, () => {
  console.log(`http-server-options listening on http://127.0.0.1:${PORT}`)
})
