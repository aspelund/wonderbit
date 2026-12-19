import { request, parse } from './protocol.mjs'

// WebSocket preserves message order. Keep the FIFO across local cancellations
// so old responses can never be paired with new inputs.
export function connectFrames() {
  const url = new URL('/stream', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  let ws
  try { ws = new WebSocket(url) }
  catch { return null } // The HTTP adapter still works without WebSocket support.
  ws.binaryType = 'arraybuffer'
  const waiting = []
  let chain, timer, latency
  function fail(message) {
    clearTimeout(timer)
    for (const job of waiting.splice(0)) job.reject(Error(message))
    ws.close()
  }
  function watchdog() {
    clearTimeout(timer)
    if (waiting.length) timer = setTimeout(() => fail('Frame stream timed out. Resume to retry.'),5000)
  }
  ws.onclose = e => fail(e.reason || 'Frame stream closed. Resume to retry.')
  ws.onmessage = ({ data }) => {
    if (!waiting.length) return fail('Unexpected console reply')
    try {
      const result = parse(new Uint8Array(data))
      const job = waiting.shift()
      const elapsed = performance.now() - job.start
      latency = latency === undefined ? elapsed : latency*0.9 + elapsed*0.1
      job.resolve(result)
      watchdog()
    } catch (e) { fail(e.message) }
  }
  return {
    get latency() { return latency },
    get ready() { return ws.readyState === WebSocket.OPEN },
    get writable() { return waiting.length < 16 },
    advance(cart, state, buttons, generation) {
      return new Promise((resolve,reject) => {
        ws.send(chain === generation ? Uint8Array.of(buttons) : request(cart,state,buttons))
        chain = generation
        waiting.push({resolve,reject,start:performance.now()})
        if (waiting.length === 1) watchdog()
      })
    },
  }
}
