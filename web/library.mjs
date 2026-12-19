import { assemble, STATE_SIZE } from './assembler.mjs'

export function serialize({ cart, state, frame }) {
  return JSON.stringify({ format: 'WonderBit/1', source: cart.source, state: [...state], frame })
}

export function deserialize(text) {
  const { format, source, state, frame } = JSON.parse(text)
  if (format !== 'WonderBit/1' || !Number.isSafeInteger(frame) || frame < 0 ||
      !Array.isArray(state) || state.length !== STATE_SIZE ||
      !state.every(b => Number.isInteger(b) && b >= 0 && b <= 255))
    throw Error('Invalid WonderBit save file.')
  return { cart: assemble(source), state: Uint8Array.from(state), frame }
}

export function download(name, text) {
  const file = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.download = name
  link.href = file
  link.click()
  setTimeout(() => URL.revokeObjectURL(file), 30000)
}

export async function builtins() {
  const load = async id => {
    const response = await fetch('/' + id + '.wb')
    if (!response.ok) throw Error('Missing cartridge ' + id)
    return [id, assemble(await response.text())]
  }
  return new Map(await Promise.all(['tide','orbit','garden','blank','balloon'].map(load)))
}
