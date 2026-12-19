// Docker Desktop's attached stdio added ~16 ms per frame on the test Mac.
// Pass a one-time token over stdin, then transfer frames on a loopback socket.
// The container publishes no ports and the listener closes after the handshake.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'

const token = randomBytes(32).toString('hex')
const waiting = new Set()
function closeListener() {
  listener.close()
  for (const socket of waiting) socket.destroy()
}

const listener = createServer(socket => {
  waiting.add(socket)
  socket.setTimeout(5000, () => socket.destroy())
  socket.on('error', () => socket.destroy())
  socket.once('close', () => waiting.delete(socket))
  socket.on('readable', function authenticate() {
    const bytes = socket.read(token.length)
    if (!bytes) return
    if (bytes.length !== token.length || !timingSafeEqual(bytes, Buffer.from(token))) return socket.destroy()
    socket.off('readable', authenticate)
    waiting.delete(socket)
    closeListener()
    socket.setTimeout(0)
    socket.setNoDelay(true)
    process.stdin.pipe(socket)
    socket.pipe(process.stdout)
    socket.once('close', () => process.stdin.destroy())
  })
})
listener.maxConnections = 8
listener.listen(0, '127.0.0.1')
await once(listener, 'listening')
const worker = spawn('docker', [
  'run', '--rm', '-i', '--platform', 'linux/amd64', '--read-only',
  '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
  '--pids-limit', '32', '--memory', '128m', '--user', '65534:65534',
  '--mount', 'type=bind,src=' + process.argv[2] + ',dst=/wonderbit,readonly',
  '--entrypoint', '/bin/bash', process.env.WONDERBIT_IMAGE || 'ubuntu:24.04',
  '-ec', 'read -r token; exec 3<>/dev/tcp/host.docker.internal/$1; printf %s "$token" >&3; exec /wonderbit <&3 >&3',
  'wonderbit', String(listener.address().port),
], { stdio: ['pipe', 'ignore', 'inherit'] })
worker.stdin.end(token + '\n')
try {
  const [code] = await once(worker, 'exit')
  process.exitCode = code ?? 1
} finally {
  closeListener()
}
