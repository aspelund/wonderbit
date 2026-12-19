// Feed the same requests to two long-lived processes. A mismatch in even
// one audio sample, status byte, map entry or pixel fails the run.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { openEngine } from '../engines.mjs'
import { bridge } from '../bridge.mjs'
import { assemble } from '../web/assembler.mjs'
import { request, REQUEST, REPLY } from '../web/protocol.mjs'

const seed = 0x5a172023
let state = seed
function random() {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  return state & 255
}

const load = async name => assemble(await readFile(new URL('../carts/' + name + '.wb', import.meta.url), 'utf8'))
const carts = await Promise.all(['tide','orbit','garden','balloon','blank'].map(load))
const lean = openEngine('lean')
const candidate = process.argv[2] ?? fileURLToPath(new URL('./run.sh',import.meta.url))
const port = bridge(candidate)
let count = 0
async function compare(bytes, name) {
  const [a,b] = await Promise.all([lean.run(bytes), port.run(bytes)])
  if (!a.equals(b)) {
    const offset = a.findIndex((v,i) => v !== b[i])
    throw Error(`${name}, packet ${count}, offset ${offset}: expected ${a[offset]}, got ${b[offset]}`)
  }
  count++
  return a
}

async function check() {
  for (const cart of carts) {
    let ram = cart.initial
    for (let i=0; i<256; i++) {
      if (i%32 === 0) await compare(request(cart,ram,i,true),cart.name + ' inspect')
      const frame = await compare(request(cart,ram,i),cart.name)
      ram = frame.subarray(0,512)
    }
  }
  for (const source of [
    'jmp 0', 'addi 7 1\njmp 0',
    '.repeat 255\naddi 1 1\n.done\nend',
    '.repeat 256\naddi 1 1\n.done',
    '.ram 242 75 254 255 255 255 0 255 255\nend',
  ]) {
    const c = assemble(source)
    for (const paused of [true,false]) await compare(request(c,c.initial,255,paused),'edge')
  }
  // Start at each possible opcode, exercise both inspection and execution.
  // Random bodies use the entire ISA. Force active sprites, overlapping
  // layers, transparent texels, unaligned scroll and clipped edges.
  for (let op=0; op<256; op++) {
    const q = new Uint8Array(REQUEST)
    for (let i=0; i<q.length; i++) q[i] = random()
    for (let i=0; i<1024; i+=4) q[i] = 1 + random()%26
    q[0] = op
    q[17408+240] = op
    for (let i=192;i<240;i+=3) {
      q[17408+i] %= 129
      q[17408+i+1] %= 97
    }
    q.set([121,94,5,121,94,6,127,95,255],17408+231)
    q[REQUEST-1] = op || 1
    await compare(q,'inspect ' + op)
    q[REQUEST-1] = 0
    await compare(q,'execute ' + op)
  }
  console.log(`Matched ${count} packets, ${(count*REPLY).toLocaleString('en-US')} reply bytes (seed ${seed}).`)
}

async function benchmark() {
  // One request outstanding. Timings include binary pipe I/O and, for
  // cross-platform engines, Docker transport and x86 translation.
  const packets = []
  for (const cart of carts.slice(0,4)) {
    let ram = cart.initial
    for (let i=0; i<120; i++) {
      const q = request(cart,ram,random())
      packets.push(q)
      ram = (await lean.run(q)).subarray(0,512)
    }
  }
  const bench = async (core, times, width) => {
    for (let i=0; i<packets.length; i+=width) {
      const t = performance.now()
      if (width === 1) await core.run(packets[i])
      else await Promise.all(packets.slice(i,i+width).map(q => core.run(q)))
      times.push(performance.now()-t)
    }
  }
  const stats = (name, times, width) => {
    if (width > 1) {
      const rate = times.length * width * 1000 / times.reduce((a,b) => a+b)
      console.log(`${name} (batches of ${width}) ${Math.round(rate)} frames/s`)
      return
    }
    times.sort((x,y) => x-y)
    const median = times[times.length/2]
    console.log(`${name} (n=${times.length}) median ${median.toFixed(4)} ms, p95 ${times[Math.floor(times.length*0.95)].toFixed(4)} ms`)
  }
  // Independent requests can overlap during preview or offline rendering.
  for (const width of [1,16]) {
    const a = [], b = []
    for (let i=0; i<4; i++) {
      if (i%2 === 0) { await bench(lean,a,width); await bench(port,b,width) }
      else { await bench(port,b,width); await bench(lean,a,width) }
    }
    stats('Lean',a,width)
    stats(candidate,b,width)
  }
}

try {
  await check()
  await benchmark()
} finally {
  lean.stop()
  port.stop()
}
