import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

test('proved launcher rejects stale sources, binary and incomplete manifests', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'wb-proved-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const launcher = join(dir, 'proved/run.sh')
  await cp(new URL('../rattle/proved/run.sh', import.meta.url), launcher)
  const verify = () => execFileSync(launcher, ['--verify'], { stdio: 'pipe' })
  await cp(new URL('../rattle/proved/inputs.sh', import.meta.url), join(dir, 'proved/inputs.sh'))
  const files = execFileSync('bash', ['-c', 'source proved/inputs.sh; printf "%s\\n" "${inputs[@]}"'],
    { cwd: new URL('../rattle/', import.meta.url), encoding: 'utf8' }).trim().split('\n')
  for (const required of ['src/engine.rt', 'checks/proofs/Invariants.antt', 'checks/annotate.mjs',
    'checks/specs/Cpu.antt', 'checks/specs/Execution.antt', 'checks/specs/Raster.antt',
    'checks/specs/Refinement.antt']) {
    assert.ok(files.includes(required))
  }
  files.push('out/proved/wonderbit')
  for (const file of files) await mkdir(dirname(join(dir, file)), { recursive: true })
  const manifest = join(dir, 'out/proved/SHA256SUMS')
  const contents = file => file === 'proved/inputs.sh'
    ? readFileSync(new URL('../rattle/proved/inputs.sh', import.meta.url)) : file
  const lines = files.map(file => createHash('sha256').update(contents(file)).digest('hex') + '  ' + file + '\n')
  for (const file of files) await writeFile(join(dir, file), contents(file))
  assert.throws(verify)
  await writeFile(manifest, lines.slice(0, -1).join(''))
  assert.throws(verify)
  await writeFile(manifest, lines.join(''))
  verify()
  for (const file of files) {
    await writeFile(join(dir, file), 'changed')
    assert.throws(verify, file)
    await writeFile(join(dir, file), contents(file))
  }
  verify()
})

test('the proof build annotates the shared engine without changing any function body', () => {
  const source = readFileSync(new URL('../rattle/src/engine.rt', import.meta.url), 'utf8')
  const annotated = execFileSync(process.execPath, ['checks/annotate.mjs'],
    { cwd: new URL('../rattle/', import.meta.url), encoding: 'utf8' })
  assert.equal(annotated.match(/^#\[total\]$/gm).length, 7)
  const stripped = annotated.replace(/^#\[total\]\n/gm, '')
    .replace(/(?:\n    (?:requires|ensures) \{[^\n]*\})+\n\{/g, ' {')
  assert.equal(stripped, source)
})

test('the proof build rejects an instruction change in Tangerine Skies', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'wb-fixtures-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const path of ['rattle/checks', 'web/assembler.mjs', 'carts']) {
    await cp(new URL('../' + path, import.meta.url), join(dir, path), { recursive: true })
  }
  const generate = () => execFileSync(process.execPath, ['rattle/checks/fixtures.mjs', 'Bounds.antt'],
    { cwd: dir, encoding: 'utf8', stdio: 'pipe' })
  assert.match(generate(), /pub fn balloon/)
  const path = join(dir, 'carts/balloon.wb')
  await writeFile(path, 'end\n')
  assert.throws(generate, /instruction bank must match/)
})

test('the installed player build requires byte refinement for the whole packet', () => {
  const annotated = execFileSync(process.execPath, ['checks/annotate.mjs'],
    { cwd: new URL('../rattle/', import.meta.url), encoding: 'utf8' })
  const contract = annotated.slice(annotated.indexOf('pub fn respond(')).split('\n{')[0]
  assert.doesNotMatch(contract, /requires/)
  assert.match(contract, /ensures \{ .*specs\.Exact q\.now f\.new \}/)
  const spec = readFileSync(new URL('../rattle/checks/specs/Refinement.antt', import.meta.url), 'utf8')
  assert.match(spec, /^Exact q f = \(i : ℕ\) → i < 13203 → memory f i ≡ respond \(memory q\) i$/m)
})
