import { assemble, patch } from './assembler.mjs'
import { exchange } from './protocol.mjs'

// A draft is disposable, and publishing checks the same base again. Use
// literal unique matches so the programmer never needs to repeat a large atlas.
export function edit(source, edits) {
  if (!Array.isArray(edits) || !edits.length || edits.length > 64) throw Error('Expected 1–64 edits')
  for (const { find, replace } of edits) {
    if (typeof find !== 'string' || !find || typeof replace !== 'string' ||
        source.indexOf(find) < 0 || source.indexOf(find) !== source.lastIndexOf(find))
      throw Error('Search text must occur exactly once: ' + String(find).slice(0, 100))
    source = source.replace(find, () => replace)
    if (source.length > 65536) throw Error('Cartridge source is too large')
  }
  return source
}

export function workbench(player, send = exchange) {
  let draft, attempt = 0
  const check = base => {
    if (base !== player.version) throw Error('Cartridge changed. Inspect the current version first.')
  }
  return {
    async develop({ base, source, edits, restart = false, buttons = 0 }) {
      check(base)
      if (!Number.isInteger(buttons) || buttons < 0 || buttons > 255) throw Error('Expected a button byte')
      if ((source === undefined) === (edits === undefined)) throw Error('Provide either source or edits')
      const id = ++attempt
      draft = null
      const cart = assemble(source ?? edit(player.cart.source, edits))
      let state = restart ? cart.initial : patch(player.state, player.cart, cart)
      const frames = []
      let peak = 0
      for (let i = 0; i < 24; i++) {
        const f = await send(cart, state, buttons, false)
        check(base)
        if (id !== attempt) throw Error('Preview superseded')
        if (f.exhausted) throw Error('Instruction budget reached on test frame ' + (i + 1))
        state = f.state
        peak = Math.max(peak, f.cycles)
        if (i === 0 || i === 23) frames.push(f)
      }
      draft = { id, cart, base, restart }
      return { draft: id, peak, frames }
    },
    publish(id) {
      if (!draft || draft.id !== id) throw Error('Test this draft again before publishing')
      check(draft.base)
      player.replace(draft.cart, draft.restart)
      draft = null
      return player.version
    },
  }
}
