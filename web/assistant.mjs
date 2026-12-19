import { connect } from './live.mjs'
import { preview } from './media.mjs'
import { exchange } from './protocol.mjs'

export function assistant({ player, editor, sync, report, dirty }) {
  const button = document.querySelector('#voice')
  const caption = document.querySelector('#caption')
  const canvas = document.querySelector('.bezel canvas')
  let live, hold, status = 'offline', transcript = ''
  function change(mode) {
    status = mode
    button.classList.toggle('active', mode !== 'offline')
    button.querySelector('span').textContent = {
      offline: 'Start voice', connecting: 'Cancel', live: 'End voice', closing: 'Ending…',
    }[mode]
    if (mode === 'offline') live = hold = null
  }
  async function apply(args, name) {
    if (status !== 'live') throw Error('Voice disconnected')
    if (name === 'inspect') {
      const {cart, state, frame} = player.checkpoint()
      const version = player.version
      const image = preview([await exchange(cart, state, 0, true)])
      const lines = cart.source.split('\n')
      const tiles = lines.filter(l => /^\s*\.tile /i.test(l))
      return { version, frame, image, ram: [...state.slice(0,256)], map: [...state.slice(256)],
        tiles: tiles.map(line => line.trim().split(/\s+/)[1]),
        source: args.art ? cart.source : lines.filter(l => !/^\s*\.tile /i.test(l)).join('\n') }
    }
    if (name === 'press') {
      if (!player.running) throw Error('Paused')
      if (!Number.isInteger(args.buttons) || args.buttons < 0 || args.buttons > 255 ||
          !Number.isInteger(args.frames) || args.frames < 1 || args.frames > 120) throw Error('Invalid input')
      hold = { buttons: args.buttons, frames: args.frames, version: player.version }
      return { queued: args.frames }
    }
    if (dirty()) throw Error('User has pending manual edits')
    if (name === 'develop') {
      const {frames, ...result} = await editor.develop(args)
      return { ...result, image: preview(frames) }
    }
    if (name === 'publish') editor.publish(args.draft)
    else if (name === 'undo' && args.base === player.version) player.undo()
    else throw Error('Unsupported action or stale version')
    sync()
    return { installed: player.version }
  }
  button.onclick = () => {
    if (live) return live.close()
    report('')
    transcript = ''
    caption.textContent = ''
    live = connect({
      canvas, audio: document.querySelector('#speech'), apply, status: change, report,
      transcript: event => {
        if (event.type === 'session.input_transcript.delta') return
        transcript = (transcript + event.delta).slice(-180)
        caption.textContent = transcript
      },
    })
  }
  button.disabled = false
  window.addEventListener('pagehide', () => live?.close())
  return () => hold?.version === player.version && hold.frames-- > 0 ? hold.buttons : 0
}
