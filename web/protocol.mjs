import { ROM_SIZE, STATE_SIZE } from './assembler.mjs'
export const WIDTH = 128, HEIGHT = 96, SAMPLES = 400
export const REQUEST = ROM_SIZE + STATE_SIZE + 2
const AUDIO = STATE_SIZE + WIDTH * HEIGHT
export const REPLY = AUDIO + SAMPLES + 3

export function request(cart, state, buttons = 0, paused = false) {
  if (cart.rom.byteLength !== ROM_SIZE || state.byteLength !== STATE_SIZE) throw Error('Invalid machine data')
  const body = new Uint8Array(REQUEST)
  body.set(cart.rom)
  body.set(state, ROM_SIZE)
  body[REQUEST - 2] = buttons
  body[REQUEST - 1] = Number(paused)
  return body
}

export function parse(bytes) {
  if (bytes.length !== REPLY) throw Error('Incomplete console frame')
  return {
    state: bytes.slice(0, STATE_SIZE),
    pixels: bytes.subarray(STATE_SIZE, AUDIO),
    pcm: bytes.subarray(AUDIO, AUDIO + SAMPLES),
    cycles: bytes.at(-3) + 256 * bytes.at(-2),
    exhausted: bytes.at(-1) !== 0,
  }
}

export async function exchange(cart, state, buttons, paused) {
  const response = await fetch('/frame', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: request(cart, state, buttons, paused),
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw Error('Console unavailable (' + response.status + '). Try resuming.')
  return parse(new Uint8Array(await response.arrayBuffer()))
}
