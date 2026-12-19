import { spawn } from 'node:child_process'
import { REQUEST, REPLY } from './web/protocol.mjs'

// Requests are self-contained. Replies are matched in order, even when
// stdout splits a frame or coalesces frames from different clients.
export function bridge(binary) {
  const child = spawn(binary, [], { stdio: ['pipe', 'pipe', 'inherit'] })
  const pending = []
  let buffered = Buffer.alloc(0), failure
  function stop(error = Error('Core stopped')) {
    if (failure) return
    failure = error
    for (const { reject } of pending.splice(0)) reject(error)
    child.kill()
  }
  child.once('error', stop)
  child.once('exit', () => stop())
  child.stdin.on('error', stop)
  child.stdout.on('error', stop)
  child.stdout.on('data', chunk => {
    buffered = buffered.length ? Buffer.concat([buffered, chunk]) : chunk
    while (buffered.length >= REPLY) {
      const job = pending.shift()
      if (!job) return stop(Error('Unexpected frame'))
      job.resolve(buffered.subarray(0, REPLY))
      buffered = buffered.subarray(REPLY)
    }
  })
  return {
    stop,
    async run(packet) {
      if (failure) throw failure
      if (packet.byteLength !== REQUEST) throw Error('Bad request size')
      if (pending.length >= 32) throw Error('Core busy')
      return new Promise((resolve, reject) => {
        pending.push({ resolve, reject })
        child.stdin.write(packet)
      })
    },
  }
}
