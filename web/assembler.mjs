// The assembler and editor are outside the verified core. The core accepts
// *every* possible byte sequence of the right size, including corrupt ROMs.
export const ROM_SIZE = 17408
export const STATE_SIZE = 512
export const MAX_SOURCE = 65536

const ops = [
  'end', 'set d n', 'mov d r', 'add d r', 'addi d n', 'sub d r', 'andi d n', 'ori d n',
  'xor d r', 'shl d n', 'shr d n', 'ld d r', 'st r r', 'peek d r', 'poke r r', 'jmp label',
  'beq r r label', 'bne r r label', 'blt r r label', 'jeq r n label', 'jne r n label',
  'jlt r n label', 'mul d r', 'and d r', 'or d r', 'xori d n', 'muli d n',
]
export const instructionSet = ops.join(', ')
const formats = new Map(ops.map((spec, opcode) => {
  const [name, ...args] = spec.split(' ')
  return [name, { opcode, args }]
}))
const identifier = /^[a-z_][a-z0-9_]*$/i
const number = /^(?:[0-9]+|0x[0-9a-f]{1,2})$/i

// Single-level counted blocks expand before addresses are assigned. Labels
// beginning with @ are private to each expansion. Keep original line numbers.
function* lines(source) {
  const input = source.split('\n').map(s => s.split(';')[0].trim())
  for (let i = 0; i < input.length; i++) {
    if (!input[i]) continue
    const repeat = /^\.repeat\s+(\d+)$/i.exec(input[i])
    if (!repeat) {
      yield [i + 1, input[i]]
      continue
    }
    const count = Number(repeat[1])
    if (count < 1 || count > 256) throw Error('Line ' + (i + 1) + ' · Expected 1–256 repeats')
    const stop = input.findIndex((s, j) => j > i && s.toLowerCase() === '.done')
    if (stop < 0) throw Error('Line ' + (i + 1) + ' · Missing .done')
    for (let n = 0; n < count; n++) {
      for (let j = i + 1; j < stop; j++) {
        const code = input[j]
        if (!code) continue
        if (code.startsWith('.')) throw Error('Line ' + (j + 1) + ' · Only instructions and labels inside .repeat')
        yield [j + 1, code.replaceAll('@', '_block' + i + '_' + n + '_')]
      }
    }
    i = stop
  }
}

export function assemble(source) {
  if (typeof source !== 'string' || source.length > MAX_SOURCE) throw Error('Expected up to 64 KiB of source.')
  const rom = new Uint8Array(ROM_SIZE)
  const initial = new Uint8Array(STATE_SIZE)
  const symbols = new Map()
  const patterns = new Set()
  const pending = []
  let pc = 0, line = 0, name = '', help = ''
  function fail(message) { throw Error('Line ' + line + ' · ' + message) }
  function byte(token) {
    if (symbols.has(token)) return symbols.get(token)
    if (!number.test(token) || Number(token) > 255) fail('Expected a byte or symbol, got ' + token)
    return Number(token)
  }
  function define(key, value) {
    if (!identifier.test(key) || symbols.has(key) || value > 255) fail('Invalid or duplicate symbol ' + key)
    symbols.set(key, value)
  }
  for (const [index, code] of lines(source)) {
    line = index
    const [head, ...args] = code.toLowerCase().split(/[\s,]+/)
    if (head === '.name' || head === '.help') {
      const text = code.slice(5).trim()
      const limit = head === '.name' ? 32 : 240
      if (!text || text.length > limit) fail('Expected 1–' + limit + ' characters')
      if (head === '.name') name = text
      else help = text
    } else if (head.endsWith(':') && args.length === 0) {
      define(head.slice(0, -1), pc)
    } else if (head === '.let' && args.length === 2) {
      define(args[0], byte(args[1]))
    } else if (head === '.tile') {
      const id = byte(args[0])
      if (patterns.has(id)) fail('Duplicate tile ' + id)
      patterns.add(id)
      if (args.length !== 9 || args.slice(1).some(row => !/^[.0-9a-f]{8}$/.test(row)))
        fail('Expected tile ID and eight 8-pixel rows of hex digits or dots')
      const pixels = args.slice(1).join('').replaceAll('.', '0')
      for (let i = 0; i < 64; i++) rom[1024 + id * 64 + i] = parseInt(pixels[i], 16)
    } else if (head === '.map') {
      const y = byte(args[0])
      const row = args.slice(1).join('')
      if (y >= 16 || !/^[\da-f]{32}$/.test(row)) fail('Expected row 0–15 and 16 two-digit hex tile IDs')
      for (let i = 0; i < 16; i++) initial[256 + y * 16 + i] = parseInt(row.slice(i*2, i*2+2), 16)
    } else if (head === '.ram') {
      const addr = byte(args[0])
      if (args.length < 2 || addr + args.length - 1 > 256) fail('Expected data within RAM')
      initial.set(args.slice(1).map(byte), addr)
    } else {
      const format = formats.get(head)
      if (!format) fail('Unknown instruction or malformed directive ' + head)
      if (format.args.length !== args.length) fail(head + ' expects ' + format.args.join(' '))
      if (pc >= 256) fail('Only 256 instruction slots')
      pending.push({ pc: pc++, line, ...format, values: args })
    }
  }
  if (!pc) throw Error('Write at least one instruction, e.g. end')
  for (const ins of pending) {
    line = ins.line
    rom.set([ins.opcode, ...ins.values.map(byte)], ins.pc * 4)
  }
  return { name: name || 'Untitled', help, source, rom, initial, slots: pc, tiles: patterns.size }
}

// Apply only changes to initialization data. A code/art edit alone preserves
// all 512 bytes, even if some map cells were overwritten during play.
export function patch(state, before, after) {
  return state.map((v, i) => before.initial[i] === after.initial[i] ? v : after.initial[i])
}
