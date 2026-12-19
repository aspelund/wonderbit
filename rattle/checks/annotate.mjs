// The same bodies also compile as Rust and with Rattle's bootstrap compiler.
// Attach proof-only clauses at function headers, leaving every body intact.
import { readFileSync } from 'node:fs'

const contracts = new Map([
  ['arithmetic', [
    'requires { (x < 256) × (y < 256) }',
    'ensures { result ≡ specs.math op x y % 256 }',
  ]],
  ['execute', [
    'requires { specs.get_or f.old 13202 0 ≡ 0 }',
    'ensures { specs.Status f.new result }',
  ]],
  ['limit', ['ensures { (result ≤ 256) × (result ≡ specs.estimate q.now) }']],
  ['background', ['ensures { specs.Painted f.old f.new 12800 }']],
  ['sprites', [
    'requires { specs.Colors f.old 12800 }',
    'ensures { specs.Painted f.old f.new 12800 }',
  ]],
  ['mix', ['ensures { specs.Mixed f.old f.new }']],
  ['respond', ['ensures { specs.Response q.now f.new }']],
])

const source = readFileSync(new URL('../src/engine.rt', import.meta.url), 'utf8')
const result = source.replace(/^(?:pub )?fn (\w+)\(.*? \{$/gm, (header, name) => {
  const clauses = contracts.get(name)
  if (!clauses) throw Error('Missing contract for ' + name)
  contracts.delete(name)
  const annotated = clauses.length ? [header.slice(0, -2), ...clauses.map(c => '    ' + c), '{'].join('\n') : header
  return '#[total]\n' + annotated
})
if (contracts.size) throw Error('Unmatched contracts for ' + [...contracts.keys()].join(', '))
process.stdout.write(result)
