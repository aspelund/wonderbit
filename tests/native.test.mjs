import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, cp, rm, stat, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { assemble } from '../web/assembler.mjs'
import { request, parse } from '../web/protocol.mjs'

test('fresh default builds Rust, reuses it and picks up source edits without Lean', async t => {
  const root = await mkdtemp(join(tmpdir(), 'wb-native-'))
  t.after(() => rm(root, { recursive:true, force:true }))
  const src = 'rattle/src/engine.rt'
  await mkdir(join(root,'rattle/src'), { recursive:true })
  for (const path of ['engines.mjs','bridge.mjs','web/protocol.mjs','web/assembler.mjs','rattle/mac.rs',src]) {
    await cp(new URL('../' + path, import.meta.url), join(root,path))
  }
  const { openEngine, executable } = await import(pathToFileURL(join(root,'engines.mjs')))
  const run = async () => {
    const core = openEngine()
    const c = assemble('set 0 42\nend')
    try {
      return parse(await core.run(request(c,c.initial))).state[0]
    } finally { core.stop() }
  }
  const binary = executable('rust')
  assert.equal(await run(),42)
  const original = await stat(binary)
  assert.equal(await run(),42)
  assert.equal((await stat(binary)).ino,original.ino)
  const code = await readFile(join(root,src),'utf8')
  await writeFile(join(root,src),code.replace('f[a] = q[i + 2]', 'f[a] = 43'))
  assert.equal(await run(),43)
})
