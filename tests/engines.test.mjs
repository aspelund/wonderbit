import test from 'node:test'
import assert from 'node:assert/strict'
import { executable, paired } from '../engines.mjs'
import { REPLY } from '../web/protocol.mjs'

test('engine selection is a closed list and cannot select another process', () => {
  assert.match(executable('lean'), /\.lake\/build\/bin\/wonderbit$/)
  assert.match(executable('rattle'), /rattle\/run.sh$/)
  assert.match(executable('proved'), /rattle\/proved\/run.sh$/)
  assert.match(executable('rust'), /rattle\/out\/wonderbit-rust$/)
  assert.throws(() => executable('/bin/bash'))
})

test('cross-check refuses a disagreement anywhere in the wire reply', async () => {
  const expected = Buffer.alloc(REPLY)
  const response = Buffer.from(expected)
  const seen = []
  const stopped = []
  const model = bytes => ({
    run(q) { seen.push(q); return bytes },
    stop() { stopped.push(bytes) },
  })
  const pair = paired(model(response),model(expected))
  const q = new Uint8Array(17922)
  assert.equal(await pair.run(q),response)
  assert.equal(seen[0],q)
  assert.equal(seen[1],q)
  for (const index of [0,511,512,12799,12800,13199,13200,13202]) {
    response[index] = 1
    await assert.rejects(pair.run(q), /disagreement/)
    response[index] = 0
  }
  pair.stop()
  assert.equal(stopped.length,2)
})
