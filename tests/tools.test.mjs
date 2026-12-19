import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, patch, MAX_SOURCE } from '../web/assembler.mjs'
import { edit, workbench } from '../web/editor.mjs'
import { Player } from '../web/player.mjs'
import { serialize, deserialize } from '../web/library.mjs'
import { request, parse, REQUEST } from '../web/protocol.mjs'
import { engine, checked } from './runtime.mjs'
import { consoleServer } from '../server.mjs'

test('assembler resolves constants, forward jumps, uppercase, compact maps and hygienic labels', () => {
  const c = assemble(`.name Test
.help This is a test
.let color 0xff
.ram 254 Color 0
.map 15 00112233445566778899aabbccddeeff
.tile 255 ........ 12345678 abcdef.. ........ ........ ........ ........ .......f
.repeat 2
  JEQ 0, color, @done ; jump
  set 0 42
  @done:
.done
end`)
  assert.equal(c.name,'Test')
  assert.equal(c.slots,5)
  assert.deepEqual([...c.rom.slice(0,16)], [19,0,255,2,1,0,42,0,19,0,255,4,1,0,42,0])
  assert.equal(c.initial[254],255)
  assert.equal(c.initial[511],255)
  assert.equal(c.rom.at(-1),15)
  assert.equal(c.rom.at(-48),10)
})

test('malformed or over-budget source cannot produce a cartridge', () => {
  for (const bad of [
    '', '.name hello', 'set 3', 'label:\nlabel:\nend', 'jmp missing', 'set 0 Infinity',
    'set 1 1.5', 'addi 2 -1', 'set 2 256', 'jmp constructor', 'eval 1', '.tile 1 abc',
    '.ram 255 1 2\nend', '.map 16 00000000000000000000000000000000\nend',
    '.repeat 0\nend\n.done', '.repeat 2\nend', '.repeat 2\n.repeat 2\nend\n.done\n.done',
    '.repeat 256\nend\n.done\nend', 'end\n'.repeat(257), ' '.repeat(MAX_SOURCE)+'end',
  ]) assert.throws(() => assemble(bad))
})

test('snapshot roundtrip reassembles the exact ROM, rejects malformed bytes and never evaluates source', () => {
  const cart = assemble('.name Original\nend')
  const point = {cart, state:cart.initial.slice(), frame:10923}
  point.state[255] = 241
  const blob = serialize(point)
  assert.deepEqual(deserialize(blob), point)
  for (const bad of [ {format:'other'}, {state:[]}, {state:Array(512).fill(257)}, {state:Array(512).fill(null)},
    {frame:-1}, {frame:1.2}, {source:'alert(42)'} ]) {
    assert.throws(() => deserialize(JSON.stringify({...JSON.parse(blob),...bad})))
  }
})

test('hot patch applies initial data deltas without destroying unrelated runtime values', () => {
  const original = assemble('.ram 1 5 6\nend')
  const next = assemble('.ram 1 5 7\nend')
  const old = original.initial.slice()
  old.set([0,31,42])
  old[500] = 128
  const out = patch(old,original,next)
  assert.equal(out[1],31)
  assert.equal(out[2],7)
  assert.equal(out[500],128)
  assert.equal(old[2],42)
})

test('literal changes require a unique match and ignore replacement escapes', () => {
  assert.equal(edit('aabb',[{find:'bb',replace:'$&'}]),'aa$&')
  for (const find of ['a','aaX','']) assert.throws(() => edit('aaa',[{find,replace:'y'}]))
})

function fixture(send) {
  const p = new Player({ send, paint:()=>{}, input:()=>0, report:assert.fail })
  p.install({cart:assemble('end')})
  p.pause(false)
  return p
}
async function advance(cart, state, buttons, paused) {
  const next = state.slice()
  if (!paused) next[0]++
  return {state:next, cycles:1, exhausted:false}
}

test('rewind drops the old future, allows single stepping and keeps snapshots immutable', async () => {
  const p = fixture(advance)
  for (let n=1;n<=12;n++) await p.pump(n*20)
  assert.equal(p.frame,11)
  const later = p.checkpoint()
  p.rewind(4)
  assert.equal(p.frame,7)
  assert.equal(p.history.length,7)
  assert.equal(p.running,false)
  p.single()
  await p.pump(300)
  await p.pump(320)
  assert.equal(p.state[0],8)
  assert.equal(later.state[0],11)
})

test('late native replies cannot overwrite a reset or another cartridge', async () => {
  const { promise, resolve } = Promise.withResolvers()
  const p=fixture(() => promise)
  const job=p.pump(100)
  p.install({cart:assemble('.ram 0 20\nend')})
  resolve({state:new Uint8Array(512)})
  await job
  assert.equal(p.state[0],20)
  assert.equal(p.frame,0)
  assert.ok(p.redraw)
})

test('preview is isolated, publication preserves new progress and rollback restores the pre-edit point', async () => {
  const p=fixture(advance)
  const w=workbench(p,advance)
  const {draft,frames}=await w.develop({base:p.version,edits:[{find:'end',replace:'.name New\nend'}]})
  assert.equal(frames[1].state[0],24)
  assert.equal(p.state[0],0)
  await p.pump(0)
  await p.pump(20)
  const old = p.checkpoint()
  w.publish(draft)
  assert.equal(p.state[0],1)
  assert.equal(p.cart.name,'New')
  assert.throws(() => w.publish(draft))
  p.undo()
  assert.deepEqual(p.checkpoint(),old)
})

test('watchdog hits and stale drafts leave the active game untouched', async () => {
  const p=fixture(advance)
  const old=p.checkpoint()
  const reject=workbench(p,async () => ({exhausted:true}))
  await assert.rejects(reject.develop({base:p.version,source:'jmp 0'}),/budget/)
  assert.deepEqual(p.checkpoint(),old)
  const w=workbench(p,advance)
  const {draft}=await w.develop({base:p.version,source:'end'})
  p.install({cart:assemble('.name Next\nend')})
  assert.throws(() => w.publish(draft),/changed/)
  assert.equal(p.cart.name,'Next')
})

test('server streams native frames and only accepts bounded same-origin requests', async t => {
  let profile
  const server=consoleServer(async (_,params) => { profile=params; return [200,{sdp:'answer'}] }, engine, checked)
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const tag = engine === 'lean' ? '<body>' : `<body data-engine="${engine}" data-checked="${checked}">`
  assert.ok((await (await fetch(url)).text()).includes(tag))
  const send=(path,body,origin=url,type='application/octet-stream') =>
    fetch(url+path,{method:'POST',headers:{origin,'Content-Type':type},body})
  const c=assemble('set 0 15\nend')
  const body=request(c,c.initial)
  const reply=await send('/frame',body)
  assert.equal(reply.status,200)
  assert.equal(parse(new Uint8Array(await reply.arrayBuffer())).state[0],15)
  assert.equal((await send('/frame',body,'http://other')).status,403)
  assert.equal((await send('/frame',body.slice(1))).status,400)
  assert.equal((await send('/frame',new Uint8Array(REQUEST+1))).status,413)
  assert.equal((await fetch(url+'/server.mjs')).status,404)
  const sdp='v=0\nm=audio\nm=video'
  assert.equal((await send('/session',sdp,'http://other','application/sdp')).status,403)
  assert.equal(profile,undefined)
  assert.equal((await send('/session',sdp,url,'application/sdp')).status,200)
  assert.equal(profile.model,'gpt-live-1.2')
  assert.equal(profile.delegation.responses.model,'gpt-6.3-astra')
})

test('replay supplies recorded inputs and checks every state without reading live controls', async () => {
  const keys = [8, 64, 1, 0]
  const p = fixture(async (_, state, buttons) => {
    const next = state.slice()
    next[0] += buttons
    return {state:next}
  })
  p.input = () => keys.shift()
  for (let n=0;n<5;n++) await p.pump(n*20)
  p.input = () => assert.fail('Read controller during replay')
  p.rewind(2)
  p.rewind(1)
  assert.equal(p.future.length,3)
  p.replay()
  for (let n=0;n<4;n++) await p.pump(n*20)
  assert.equal(p.running,false)
  assert.equal(p.frame,4)
  assert.equal(p.state[0],73)
  assert.equal(p.matched,true)
  assert.equal(p.future.length,0)
})

test('a diverging replay stops before committing a mismatched write', async () => {
  const p = fixture(advance)
  await p.pump(1)
  await p.pump(21)
  p.rewind()
  await p.pump(50)
  p.replay()
  const errors = []
  p.report = msg => errors.push(msg)
  p.send = async () => ({state:new Uint8Array(512)})
  await p.pump(90)
  assert.equal(p.frame,0)
  assert.equal(p.running,false)
  assert.match(errors[0],/diverged/)
})
