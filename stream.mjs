import { WebSocket, WebSocketServer } from 'ws'
import { REQUEST, REPLY } from './web/protocol.mjs'
import { ROM_SIZE, STATE_SIZE } from './web/assembler.mjs'

// A socket owns one ordered chain of transactions. A full packet starts
// a new chain, including after a pause, rewind or edit. Only the native
// engine supplies the next state. No shared mutable state between tabs.
export function attachStream(server, core, validHost) {
  const streams = new WebSocketServer({
    noServer: true, maxPayload: REQUEST,
    perMessageDeflate: { serverNoContextTakeover: true, clientNoContextTakeover: true,
      zlibDeflateOptions: { level: 1 } },
  })
  server.on('upgrade', (req, socket, head) => {
    const host = req.headers.host
    if (req.url !== '/stream' || !validHost(req) || req.headers.origin !== 'http://' + host)
      return socket.destroy()
    streams.handleUpgrade(req, socket, head, ws => play(ws,core))
  })
  server.once('close', () => streams.close())
}

function play(ws, core) {
  let packet, pending = 0, tail = Promise.resolve()
  ws.on('error', () => ws.terminate())
  ws.on('message', (data, binary) => {
    if (!binary || !(data.length === 1 || data.length === REQUEST && data[REQUEST-1] === 0))
      return ws.close(1008, 'Invalid frame command')
    if (pending >= 32 || ws.bufferedAmount > REPLY * 32)
      return ws.close(1013, 'Frame queue full')
    pending++
    tail = tail.then(async () => {
      if (ws.readyState !== WebSocket.OPEN) return
      if (data.length === REQUEST) packet = data
      else if (!packet) return ws.close(1008, 'Missing initial packet')
      else packet[REQUEST-2] = data[0]
      const reply = await core.run(packet)
      if (ws.readyState !== WebSocket.OPEN) return
      packet.set(reply.subarray(0,STATE_SIZE), ROM_SIZE)
      ws.send(reply)
    }).catch(() => ws.close(1011, 'Frame execution failed')).finally(() => pending--)
  })
}
