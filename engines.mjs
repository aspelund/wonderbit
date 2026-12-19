import { fileURLToPath } from 'node:url'
import { accessSync, constants, mkdirSync, mkdtempSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { bridge } from './bridge.mjs'

// A checked session sends each packet to both binaries. Return a reply only
// when the entire frame (including state and PCM) matches the Lean reference.
export const defaultEngine = 'rust'
const engines = new Map([
  ['lean', './.lake/build/bin/wonderbit'],
  ['rattle', './rattle/run.sh'],
  ['proved', './rattle/proved/run.sh'],
  ['rust', './rattle/out/wonderbit-rust'],
])

export function executable(name) {
  const relative = engines.get(name)
  if (!relative) throw Error('WONDERBIT_ENGINE must be lean, rattle, proved or rust')
  return fileURLToPath(new URL(relative, import.meta.url))
}

// Build before opening the HTTP listener. Concurrent players can continue
// using the previous executable until the replacement is complete.
function prepareRust(binary) {
  const sources = ['mac.rs','src/engine.rt'].map(file =>
    fileURLToPath(new URL('./rattle/' + file, import.meta.url)))
  const build = statSync(binary, { throwIfNoEntry: false })
  if (build && sources.every(file => statSync(file).mtimeMs <= build.mtimeMs)) return
  const out = dirname(binary)
  mkdirSync(out, { recursive: true })
  const temp = mkdtempSync(join(out, 'rust-'))
  try {
    const next = join(temp, 'wonderbit')
    execFileSync('rustc', ['-O','-C','overflow-checks=yes','-D','warnings',sources[0],'-o',next],
      { stdio: 'inherit' })
    renameSync(next, binary)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

export function paired(primary, reference) {
  return {
    async run(packet) {
      const [a,b] = await Promise.all([primary.run(packet),reference.run(packet)])
      if (!a.equals(b)) throw Error('Engine disagreement')
      return a
    },
    stop() { primary.stop(); reference.stop() },
  }
}

export function openEngine(name = defaultEngine, checked = false) {
  const binary = executable(name)
  if (name === 'rust') prepareRust(binary)
  if (name === 'rattle') accessSync(new URL('./rattle/out/wonderbit-rattle', import.meta.url), constants.X_OK)
  if (name === 'proved') {
    accessSync(new URL('./rattle/out/proved/wonderbit', import.meta.url), constants.X_OK)
    // Fail before advertising a proved player if a source or artifact changed.
    execFileSync(binary, ['--verify'])
  }
  if (checked) accessSync(executable('lean'), constants.X_OK)
  accessSync(binary, constants.X_OK)
  const primary = bridge(binary)
  return checked && name !== 'lean' ? paired(primary,bridge(executable('lean'))) : primary
}
