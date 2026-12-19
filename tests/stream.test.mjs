import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket from 'ws'
import { engine, checked } from './runtime.mjs'
import { consoleServer } from '../server.mjs'
import { assemble } from '../web/assembler.mjs'
import { request, parse } from '../web/protocol.mjs'
import { Player } from '../web/player.mjs'

async function listen(t) {
  const server = consoleServer(undefined, engine, checked)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const host = '127.0.0.1:' + server.address().port
  const sockets = []
  t.after(() => {
    for (const ws of sockets) ws.terminate()
    server.close()
  })
  return (origin = 'http://' + host) => {
    const ws = new WebSocket('ws://' + host + '/stream', {origin})
    sockets.push(ws)
    return ws
  }
}

test('overlapping inputs stay ordered and isolated across clients and cartridge changes', async t => {
  const connect = await listen(t)
  const cart = assemble('add 0 247\nend')
  const other = assemble('.ram 0 50\naddi 0 5\nend')
  async function play(first) {
    const socket = connect()
    await once(socket,'open')
    const results = []
    const {promise,resolve,reject} = Promise.withResolvers()
    socket.on('error',reject)
    socket.on('close', () => reject(Error('early close')))
    socket.on('message', data => {
      results.push(parse(data).state[0])
      if (results.length === 5) resolve(results)
    })
    socket.send(request(cart,cart.initial,first))
    socket.send(Uint8Array.of(2))
    socket.send(Uint8Array.of(3))
    socket.send(request(other,other.initial))
    socket.send(Uint8Array.of(4))
    return promise
  }
  assert.deepEqual(await Promise.all([play(10),play(20)]),
    [[10,12,15,55,60],[20,22,25,55,60]])
})

test('stream rejects cross-origin connections and unknown commands', async t => {
  const connect = await listen(t)
  await assert.rejects(once(connect('http://other'),'open'))
  for (const bad of [Uint8Array.of(1),Uint8Array.of(0,0),'button']) {
    const ws = connect()
    await once(ws,'open')
    ws.send(bad)
    const [code] = await once(ws,'close')
    assert.equal(code,1008)
  }
})

function fixture() {
  const pending = [], painted = []
  const stream = {
    ready:true, writable:true,
    advance(cart,state,buttons,generation) {
      const {promise,resolve} = Promise.withResolvers()
      pending.push({generation, buttons, state, reply(n) {
        const next = state.slice()
        next[0] = n
        resolve({state:next})
      }})
      return promise
    },
  }
  const p = new Player({stream, input:()=>pending.length+1, report:assert.fail,
    paint:(f,inspect)=>{ if (!inspect) painted.push(f.state[0]) },
    send:async (cart,state)=>({state})})
  p.install({cart:assemble('end')})
  p.pause(false)
  return {p,pending,painted}
}

test('pipeline bounds outstanding work and discards late updates across pause and reload', async () => {
  const {p,pending,painted} = fixture()
  for (let n=0;n<40;n++) await p.pump(17*n)
  assert.equal(pending.length,12)
  assert.equal(p.frame,0)
  p.pause()
  for (const job of pending) job.reply(55)
  await p.pump(720)
  assert.deepEqual(painted,[])
  p.pause(false)
  await p.pump(750)
  assert.notEqual(pending.at(-1).generation,pending[0].generation)
  p.install({cart:assemble('.ram 0 23\nend')})
  pending.at(-1).reply(77)
  await p.pump(800)
  assert.equal(p.state[0],23)
  assert.equal(p.frame,0)
})

test('bursts of replies are paced and replay queues only recorded inputs', async () => {
  const {p,pending,painted} = fixture()
  for (let n=0;n<5;n++) await p.pump(17*n)
  pending.forEach((job,i)=>job.reply(i+1))
  await Promise.resolve()
  await p.pump(100)
  await p.pump(102)
  assert.deepEqual(painted,[1])
  for (let i=1;i<4;i++) await p.pump(100+17*i)
  assert.deepEqual(painted,[1,2,3,4])
  p.rewind(3)
  assert.equal(p.state[0],1)
  const start = pending.length
  p.replay()
  for (let i=0;i<5;i++) await p.pump(200+i*17)
  const replay = pending.slice(start)
  assert.deepEqual(replay.map(job=>job.buttons),[2,3,4])
  replay.forEach((job,i)=>job.reply(i+2))
  await Promise.resolve()
  for (let i=0;i<3;i++) await p.pump(300+i*17)
  assert.equal(p.state[0],4)
  assert.equal(p.matched,true)
  assert.equal(p.running,false)
})
