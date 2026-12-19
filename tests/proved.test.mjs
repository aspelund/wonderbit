import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('proved launcher rejects stale sources, binary and incomplete manifests', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'wb-proved-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const launcher = join(dir, 'proved/run.sh')
  await cp(new URL('../rattle/proved/run.sh', import.meta.url), launcher)
  const verify = () => execFileSync(launcher, ['--verify'], { stdio: 'pipe' })
  const files = ['proved/BUILD.bazel', 'proved/main.rt', 'proved/stream.rt',
    'proved/build.sh', 'proved/proofs/Lib.antt', 'src/engine.rt', 'out/proved/wonderbit']
  await mkdir(join(dir, 'proved/proofs'))
  await mkdir(join(dir, 'src'))
  await mkdir(join(dir, 'out/proved'), { recursive: true })
  const manifest = join(dir, 'out/proved/SHA256SUMS')
  const lines = files.map(file => createHash('sha256').update(file).digest('hex') + '  ' + file + '\n')
  for (const file of files) await writeFile(join(dir, file), file)
  assert.throws(verify)
  await writeFile(manifest, lines.slice(0, -1).join(''))
  assert.throws(verify)
  await writeFile(manifest, lines.join(''))
  verify()
  for (const file of files) {
    await writeFile(join(dir, file), 'changed')
    assert.throws(verify, file)
    await writeFile(join(dir, file), file)
  }
  verify()
})
