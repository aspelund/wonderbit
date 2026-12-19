// Both test packets and proof inputs come from the browser's assembler.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { assemble } from '../../web/assembler.mjs'

const trim = data => [...data.subarray(0, data.findLastIndex(x => x !== 0) + 1)]
const literal = data => 'b"' + trim(data).map(byte => '\\x' + byte.toString(16).padStart(2, '0')).join('') + '"'

const limits = { tide: 141, orbit: 190, garden: 125, balloon: 71, blank: 1 }
const proofs = [`from Prim.Native.Nat use ℕ
from std.List use List, [], ◌∷◌
from std.Path use refl, ◌≡◌
from native.List use get_or
from Rattle.checks.specs.Console use program
from Rattle.checks.specs.Analysis use limit`]

for (const [name, bound] of Object.entries(limits)) {
  const { rom, initial } = assemble(readFileSync(new URL('../../carts/' + name + '.wb', import.meta.url), 'utf8'))
  const code = rom.subarray(0, 1024)
  if (name === 'balloon') {
    const source = readFileSync(new URL('./specs/Balloon.antt', import.meta.url), 'utf8')
    const words = source.match(/words = \[([\s\S]*?)\]/)[1].split(',').map(Number)
    assert.equal(words.length, bound * 4)
    assert.deepEqual([...code], [...words, ...Array(1024 - words.length).fill(0)],
      'the assembled instruction bank must match the verified balloon program')
  } else {
    const bytes = trim(code)
    proofs.push(`abbrev ${name} : List ℕ
${name} = ${bytes.length ? '[ ' + bytes.join(', ') + ' ]' : '[]'}

pub ${name}_bound : limit (program (λ i. get_or ${name} i 0)) ≡ ${bound}
${name}_bound = refl`)
  }
  console.log('pub fn ' + name + '() -> super::engine::Packet {')
  console.log('    super::tests::load(' + literal(rom) + ', ' + literal(initial) + ')')
  console.log('}')
}
writeFileSync(process.argv[2], proofs.join('\n\n') + '\n')
