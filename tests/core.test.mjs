import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { engine } from './runtime.mjs'
import { executable, openEngine } from '../engines.mjs'
import { assemble } from '../web/assembler.mjs'
import { request, parse, REPLY } from '../web/protocol.mjs'

const bundled = id => assemble(readFileSync(new URL('../carts/' + id + '.wb', import.meta.url), 'utf8'))
const program = src => assemble(src)
function setup(t) {
  const b = openEngine(engine, true)
  t.after(() => b.stop())
  return async (cart, state = cart.initial, pad = 0, paused = false) =>
    parse(Uint8Array.from(await b.run(request(cart, state, pad, paused))))
}

test('the compiled binary rejects a truncated stream, including after a good frame', () => {
  const good = request(program('end'),new Uint8Array(512))
  const input = Buffer.concat([good,good.subarray(0,51)])
  const result = spawnSync(executable('lean'), { input })
  assert.notEqual(result.status, 0)
  assert.equal(result.stdout.length, REPLY)
  assert.match(result.stderr.toString(), /Incomplete/)
  if (engine === 'proved' || engine === 'rattle') {
    const candidate = spawnSync(executable(engine), { input })
    assert.equal(candidate.status, 2, candidate.stderr.toString())
    assert.deepEqual(candidate.stdout, result.stdout)
  }
})

test('all branch encodings, memory operations and byte ALU use the documented wire semantics', async t => {
  const run = setup(t)
  const source = `
set 0 255
addi 0 2
mov 1 0
add 1 0
sub 0 1
set 2 15
andi 2 10
ori 2 32
xor 2 1
shl 2 9
shr 2 2
set 3 33
set 4 200
st 3 4
ld 5 3
poke 3 5
peek 6 3
mul 5 1
and 5 6
or 5 1
xori 5 255
muli 5 11
beq 6 4 yes1
end
yes1:
bne 0 1 yes2
end
yes2:
blt 1 0 yes3
end
yes3:
jeq 2 20 yes4
end
yes4:
jne 1 2 fail
jlt 0 255 fail
jmp finish
fail:
end
finish:
set 7 19
end`
  const f = await run(program(source), undefined, 0x85)
  assert.deepEqual([...f.state.slice(0,8)], [255,2,20,33,200,((144&200|2)^255)*11%256,200,19])
  assert.equal(f.state[33], 200)
  assert.equal(f.state[289], 200)
  assert.equal(f.state[246], 1)
  assert.equal(f.state[247], 0x85)
  assert.equal(f.exhausted, false)
  assert.equal(f.cycles, 31)
})

test('normal halt at cycle 256 is distinct from exhaustion and a wrapped program counter', async t => {
  const run = setup(t)
  const last = program('.repeat 255\naddi 1 1\n.done\nend')
  const good = await run(last)
  assert.equal(good.cycles, 256)
  assert.equal(good.exhausted, false)
  assert.equal(good.state[1], 255)
  assert.equal((await run(last, undefined, 0, true)).cycles, 256)
  const wrap = program('.repeat 256\naddi 1 1\n.done')
  const bad = await run(wrap)
  assert.equal(bad.cycles, 256)
  assert.equal(bad.exhausted, true)
  assert.equal(bad.state[1], 0)
  const loop = program('addi 3 1\njmp 0')
  assert.equal((await run(loop)).state[3], 128)
  assert.equal((await run(loop, undefined, 0, true)).cycles, 0)
  const reserved = program('end')
  reserved.rom.fill(255)
  const stopped = await run(reserved)
  assert.equal(stopped.cycles, 1)
  assert.equal(stopped.exhausted, false)
  assert.ok(stopped.pixels.every(x => x === 15))
})

test('transparent sprite pixels, priority, clipping and wrapped scroll at the map edge', async t => {
  const run = setup(t)
  const cart = program('end')
  cart.rom.fill(2, 1024, 1088)
  cart.rom.fill(4, 1088, 1152)
  cart.rom.fill(13, 1152, 1216)
  cart.rom[1152] = 0
  cart.rom[1024 + 3*64 + 63] = 31
  cart.initial[511] = 3
  cart.initial.set([127,127],240)
  cart.initial.set([5,2,1,127,95,1],192)
  cart.initial.set([5,2,2],237)
  const f = await run(cart,cart.initial,255,true)
  assert.deepEqual(f.state, cart.initial)
  assert.equal(f.pixels[0], 15)
  assert.equal(f.pixels[1], 2)
  assert.equal(f.pixels[2*128+5], 4)
  assert.equal(f.pixels[2*128+6], 13)
  assert.equal(f.pixels[2*128+13], 2)
  assert.equal(f.pixels.at(-1), 4)
  assert.ok(f.pcm.every(x => x === 128))
})

test('PCM matches a continuous two-oscillator signal across a save boundary', async t => {
  const run = setup(t)
  const cart = program('.ram 242 113 255 245 126\n.ram 248 232 24\nend')
  const first = await run(cart)
  const next = await run(cart, first.state)
  const pulse = (p,v,a,i) => (a * 16 + p * i) % 4096 < 2048 ? v : -v
  const samples = [...first.pcm, ...next.pcm]
  assert.equal(samples.length, 800)
  samples.forEach((v,i) => assert.equal(v, 128 + pulse(113,63,232,i) + pulse(245,62,24,i)))
  assert.equal(first.state[248],(232 + 25*113)%256)
})

test('the bridge keeps simultaneous, stateless clients in order', async t => {
  const run = setup(t)
  const c = program('mov 0 247\nend')
  const results = await Promise.all(Array.from({ length: 28 }, (_,i) => run(c, c.initial,i)))
  assert.deepEqual(results.map(f => f.state[0]), Array.from({length:28},(_,i) => i))
})

test('Pearl Patrol can score, chime, get stung and lose a point', async t => {
  const run = setup(t)
  const cart = bundled('tide')
  let f = await run(cart,cart.initial,2|16)
  assert.equal(f.state[0],31)
  for (let i=0; i<29; i++) f = await run(cart,f.state,2|16)
  assert.equal(f.state[4],1)
  assert.equal(f.state[239],41)
  assert.ok(f.pcm.some(x => x !== 128))
  const state = f.state.slice()
  state[0] = 50 + state[246]
  state[1] = 60
  const hit = await run(cart,state)
  assert.equal(hit.state[0],12)
  assert.equal(hit.state[4],0)
  assert.equal(hit.state[8],36)
})

test('Star Courier respawns a delivery and handles a meteor hit', async t => {
  const run = setup(t)
  const cart = bundled('orbit')
  cart.initial.set([31,48],198)
  const success = await run(cart)
  assert.equal(success.state[3],1)
  assert.equal(success.state[198],130)
  success.state.set([31,48],201)
  const fail = await run(cart,success.state)
  assert.equal(fail.state[3],0)
  assert.ok(fail.state[5]>0)
})

test('Bloom Box uses rising edges for editing and emits notes', async t => {
  const run = setup(t)
  const cart = bundled('garden')
  const first = await run(cart,cart.initial,16)
  assert.ok(first.pcm.some(x => x !== 128))
  const cell = 256+4*16+2
  assert.notEqual(first.state[cell],cart.initial[cell])
  const held = await run(cart,first.state,16)
  assert.equal(held.state[cell],first.state[cell])
  const released = await run(cart,held.state,0)
  const last = await run(cart,released.state,16)
  assert.equal(last.state[cell],cart.initial[cell])
})

for (const [id, limit] of Object.entries({ tide:141, orbit:190, garden:125, blank:1 })) {
  test(id + ' has a positive Lean certificate and replays identically across restore', async t => {
    const run = setup(t)
    const cart = bundled(id)
    assert.equal((await run(cart,cart.initial,0,true)).cycles, limit)
    let state = cart.initial
    const history = []
    for (let i=0; i<256; i++) {
      const f = await run(cart,state,i)
      assert.ok(f.cycles <= limit && !f.exhausted)
      history.push(f)
      state = f.state
    }
    state = history[190].state.slice()
    for (let i=191;i<256;i++) {
      const f = await run(cart,state,i)
      assert.deepEqual(f,history[i])
      state = f.state
    }
  })
}

test('the spoken demo assembles to the exact 284-byte prefix assumed by the Lean gameplay proof', async t => {
  const run = setup(t)
  const result = spawnSync('lake',['env','lean','--run','tests/cartridge.lean'],{encoding:'utf8'})
  assert.equal(result.status,0,result.stderr)
  const bytes = result.stdout.trim().split(/\s+/).map(Number)
  assert.equal(bytes.length,284)
  const c = bundled('balloon')
  assert.deepEqual([...c.rom.slice(0,bytes.length)],bytes)
  assert.equal((await run(c, c.initial, 0, true)).cycles,71)
  assert.equal(c.initial[0],56)
  assert.equal(c.initial[1],36)
  const held = await run(c,c.initial,1)
  assert.equal(held.state[0],55)
  assert.deepEqual([...held.state.slice(192,210)],[
    55,36,1,63,36,2,55,44,3,63,44,4,55,52,5,63,52,6,
  ])
})
