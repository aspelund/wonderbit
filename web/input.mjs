const keys = {
  ArrowLeft: 1, KeyA: 1, ArrowRight: 2, KeyD: 2, ArrowUp: 4, KeyW: 4, ArrowDown: 8, KeyS: 8,
  KeyX: 16, KeyZ: 32, Enter: 64, ShiftLeft: 128, ShiftRight: 128,
}
export function controls(toggle) {
  const held = new Map()
  const buttons = [...document.querySelectorAll('button[data-bit]')]
  let mask = 0, edges = 0
  function update(id, value = 0) {
    if (value) held.set(id, value)
    else held.delete(id)
    mask = 0
    for (const bit of held.values()) mask |= bit
    edges |= value
    for (const el of buttons) el.classList.toggle('pressed', !!(mask & Number(el.dataset.bit)))
  }
  function clear() { held.clear(); edges = 0; update('') }
  for (const el of buttons) {
    el.addEventListener('pointerdown', e => {
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      update(e.pointerId, Number(el.dataset.bit))
    })
    el.addEventListener('lostpointercapture', e => update(e.pointerId))
    el.addEventListener('click', e => {
      if (!e.detail) edges |= Number(el.dataset.bit)
    })
  }
  window.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select, [contenteditable], dialog') ||
        e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
    if (e.target.closest('button') && ['Enter','Space'].includes(e.code)) return
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) toggle()
    }
    if (!keys[e.code]) return
    e.preventDefault()
    if (!e.repeat) update(e.code, keys[e.code])
  })
  window.addEventListener('keyup', e => { if (held.has(e.code)) update(e.code) })
  window.addEventListener('blur', clear)
  return () => {
    const keys = mask | edges
    edges = 0
    const gamepad = navigator.getGamepads?.().find(g => g?.mapping === 'standard')
    if (!gamepad) return keys
    const down = i => gamepad.buttons[i]?.pressed
    const [x,y] = gamepad.axes
    return keys | (down(14) || x < -0.5 ? 1 : 0) | (down(15) || x > 0.5 ? 2 : 0) |
      (down(12) || y < -0.5 ? 4 : 0) | (down(13) || y > 0.5 ? 8 : 0) |
      (down(0) ? 16 : 0) | (down(1) ? 32 : 0) | (down(9) ? 64 : 0) | (down(8) ? 128 : 0)
  }
}
