import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { start } from './session.mjs'
import { profile } from './voice.mjs'
import { openEngine, defaultEngine } from './engines.mjs'
import { attachStream } from './stream.mjs'
import { REQUEST } from './web/protocol.mjs'

const assets = new Map([
  ['/', ['./web/index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['./web/style.css', 'text/css']],
  ...['app','assembler','protocol','stream','media','input','player','editor','assistant','library','live','events'].map(
    name => ['/' + name + '.mjs', ['./web/' + name + '.mjs', 'text/javascript']]),
  ...['tide','orbit','garden','blank','balloon'].map(name => ['/' + name + '.wb', ['./carts/' + name + '.wb', 'text/plain']]),
  ['/manual', ['./MANUAL.md', 'text/plain; charset=utf-8']],
  ['/proofs', ['./VERIFICATION.md', 'text/plain; charset=utf-8']],
])

function validHost(req) {
  const port = req.socket.localPort
  return ['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host)
}

export function consoleServer(openSession = start, engine = defaultEngine, checked = false) {
  const core = openEngine(engine, checked)
  const server = createServer(async (req, res) => {
    if (!validHost(req)) { res.writeHead(403); res.end(); return }
    function send(code, body = '', mime = 'text/plain') {
      res.writeHead(code, {
        'Content-Type': mime,
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws://" + req.headers.host + "; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        'Permissions-Policy': 'camera=(), display-capture=(), microphone=(self)',
      })
      res.end(body)
    }
    const host = req.headers.host
    try {
      if (req.method === 'GET' && assets.has(req.url)) {
        const [file, type] = assets.get(req.url)
        const body = await readFile(new URL(file, import.meta.url))
        if (req.url === '/' && engine !== 'lean') {
          return send(200, body.toString().replace('<body>',
            '<body data-engine="' + engine + '" data-checked="' + checked + '">'), type)
        }
        return send(200, body, type)
      }
      const frame = req.url === '/frame'
      if (req.method !== 'POST' || (!frame && req.url !== '/session')) return send(404)
      if (req.headers.origin !== 'http://' + host ||
          req.headers['content-type'] !== (frame ? 'application/octet-stream' : 'application/sdp')) return send(403)
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > (frame ? REQUEST : 65536)) return send(413)
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks)
      if (frame) {
        if (size !== REQUEST) return send(400)
        return send(200, await core.run(bytes), 'application/octet-stream')
      }
      const sdp = bytes.toString()
      if (!sdp.startsWith('v=0') || !sdp.includes('m=audio') || !sdp.includes('m=video')) return send(400)
      const [code, data] = await openSession(sdp, profile)
      send(code, JSON.stringify(data), 'application/json')
    } catch {
      send(503, '{"error":"WonderBit is unavailable. Check the console server."}', 'application/json')
    }
  })
  attachStream(server, core, validHost)
  server.once('close', () => core.stop())
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const engine = process.env.WONDERBIT_ENGINE || defaultEngine
  const checked = process.env.WONDERBIT_CHECK === '1'
  const server = consoleServer(start, engine, checked)
  server.listen(Number(process.env.WONDERBIT_PORT || 8788), '127.0.0.1', () =>
    console.log('WonderBit ' + engine + (checked ? ' + Lean check' : '') + '  http://127.0.0.1:' + server.address().port))
}
