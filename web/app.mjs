import { controls } from './input.mjs'
import { display, palette, speaker } from './media.mjs'
import { exchange } from './protocol.mjs'
import { connectFrames } from './stream.mjs'
import { Player } from './player.mjs'
import { assemble } from './assembler.mjs'
import { workbench } from './editor.mjs'
import { assistant } from './assistant.mjs'
import { builtins, deserialize, serialize, download } from './library.mjs'

const $ = id => document.getElementById(id)
const { engine = 'lean', checked } = document.body.dataset
if (engine === 'lean') {
  $('verified').innerHTML = '<span>✓</span> Lean verified'
  $('verified').setAttribute('aria-label', 'Lean verified console core')
} else {
  const info = {
    rust: {
      label: 'Native Rust', paired: 'Rust + Lean', title: 'Native Rust console core',
      description: 'Rust runs the CPU, graphics and sound directly on this computer. The Rust and Rattle builds share the same engine source.',
    },
    rattle: {
      label: 'Rattle · experimental', paired: 'Rattle + Lean', title: 'Experimental console core',
      description: 'AnTT checked a conditional theorem for this executable. Z3 and cvc5 checked 98 paths across 14 loops. This stage0 build uses unproved mode.',
    },
    proved: {
      label: 'Rattle ✓', paired: 'Rattle ✓ + Lean', title: 'Rattle safety proof',
      description: 'Rattle checks this Linux executable for memory safety. With sufficient resources, the frame engine terminates without panics. The proof covers the mixer and palette bounds. It does not establish full agreement with Lean or guarantee that stream I/O finishes.',
    },
  }[engine]
  const label = checked === 'true' ? info.paired : info.label
  $('verified').textContent = label
  $('verified').setAttribute('aria-label', label)
  document.title = 'WonderBit · ' + label
  const proof = $('proof')
  proof.querySelector('h3').textContent = 'WonderBit · ' + label
  proof.querySelector('h2').textContent = info.title
  const paragraphs = proof.querySelectorAll('p')
  paragraphs[0].textContent = info.description
  paragraphs[1].textContent = 'The complete console proof covers the Lean reference. ' +
    (checked === 'true' ? 'Every reply must also match Lean byte for byte before display.' :
      'This session runs without a Lean comparison.')
  proof.querySelector('.demo h3').textContent = 'Lean reference demo'
}
const report = message => { $('issue').textContent = message }
const screen = display(document.querySelector('.bezel canvas'))
const sound = speaker()
const dirty = () => $('code').value !== player.cart.source
const ids = ['play','source','machine']
const pad = controls(toggle)
let voiceInput = () => 0
let carts, slot, map = false, rendered = 0, last = performance.now(), fps = 0
let device = null, imported = false
const player = new Player({
  stream: connectFrames(),
  report, input: () => pad() | voiceInput(),
  paint(frame, inspect) {
    screen(frame.pixels)
    if (inspect) {
      device = null
      $('bound').textContent = frame.cycles
        ? engine === 'lean' ? '✓ Proven to halt in at most ' + frame.cycles + ' cycles for every input and state.'
          : 'Static estimate · up to ' + frame.cycles + ' cycles'
        : 'No static bound found. The watchdog still limits every frame to 256 cycles.'
      $('bound').classList.toggle('proven', !!frame.cycles)
    } else {
      device = frame
      rendered++
      if (player.running) sound.play(frame.pcm)
    }
    timeline()
    if (frame.exhausted) report('The 256-cycle watchdog stopped this frame. Inspect your loops in Source.')
    if (!$('machine').hidden) machine()
  },
})
const editor = workbench(player)
function machine() {
  $('counter').textContent = player.frame.toLocaleString()
  $('cycles').textContent = device ? device.cycles + ' / 256 cycles' : 'Ready'
  $('cycles').classList.toggle('hot', !!device?.exhausted)
  const data = player.state.subarray(map ? 256 : 0, map ? 512 : 256)
  const hex = n => n.toString(16).padStart(2, '0')
  $('bytes').textContent = Array.from({length:16}, (_,i) =>
    hex(i * 16) + ' │ ' + [...data.subarray(i*16, (i+1)*16)].map(hex).join(' ')).join('\n')
}
function tab(name) {
  for (const id of ids) $(id).hidden = id !== name
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', b.dataset.tab === name)
  if (name === 'machine') machine()
}
function timeline() {
  $('back').disabled = !player.history.length
  const remaining = player.future.length
  $('timeline').hidden = !remaining && !player.matched
  if ($('timeline').hidden) return
  $('position').textContent = player.matched ? '✓ Replay matched every state' :
    player.replaying ? 'Checking replay · ' + remaining + ' left' : 'Rewound ' + remaining + ' frames'
  $('replay').hidden = player.replaying || player.matched
  if (player.matched) transport()
}
function transport() {
  const running = player.running
  $('run').disabled = false
  $('run').querySelector('span').textContent = running ? 'Pause' : 'Play'
  $('run').querySelector('path').setAttribute('d', running ? 'M8 5v14m8-14v14' : 'M6 4l13 8-13 8z')
  $('run').querySelector('path').setAttribute('stroke-width', running ? '4' : '2')
  const ms = player.stream?.latency
  $('rate').title = !player.stream?.ready ? 'HTTP · one request per frame' :
    ms === undefined ? 'Frame stream connected' : 'WebSocket · ' + Math.round(ms) + ' ms round trip'
  $('rate').textContent = running ? (fps ? fps + ' FPS' : 'Running') : 'Paused'
}
function toggle() {
  if (!player.cart) return
  report('')
  player.pause(player.running)
  timeline()
  transport()
}
function sync() {
  const cart = player.cart
  $('title').textContent = cart.name
  $('help').textContent = cart.help || 'Use the controller or open Source to explore the cartridge.'
  $('code').value = cart.source
  $('stats').textContent = cart.slots + ' / 256 instructions · ' + cart.tiles + ' tiles'
  $('recent').hidden = !imported || slot === 'import'
  $('undo').disabled = !player.versions.length
  $('original').hidden = !carts.has(slot) || carts.get(slot).source === cart.source
  for (const b of $('library').children) b.setAttribute('aria-pressed', b.dataset.slot === slot)
  report('')
  device = null
  $('bound').textContent = 'Checking cartridge…'
  $('cold').checked = false
  transport()
  persist()
}
function persist() {
  if (!slot) return
  try {
    localStorage.setItem('wonderbit.' + slot, serialize(player.checkpoint()))
    localStorage.setItem('wonderbit.active', slot)
  } catch { report('Local storage full or disabled. Use Save state to keep your work.') }
}
function select(id, file = null) {
  if (slot === id && !file) return
  if (player.cart && dirty() && !confirm('Discard unapplied source edits?')) return
  persist()
  let point = file
  if (!point) {
    try {
      const raw = localStorage.getItem('wonderbit.' + id)
      if (raw) point = deserialize(raw)
    } catch { /* Reset an invalid local cache to the bundled cartridge. */ }
  }
  if (!point && !carts.has(id)) id = 'tide'
  slot = id
  if (id === 'import') imported = true
  player.install(point ?? { cart: carts.get(id) })
  player.pause(Boolean(file?.state))
  sync()
  tab(id === 'blank' ? 'source' : 'play')
}
function library() {
  let index = 0
  for (const [id, cart] of carts) {
    if (id === 'balloon') {
      const draw = display(document.querySelector('#demo canvas'))
      exchange(cart,cart.initial,0,false).then(f => draw(f.pixels)).catch(e => report(e.message))
      continue
    }
    const button = document.createElement('button')
    button.dataset.slot = id
    const name = document.createElement('span')
    const number = document.createElement('small')
    number.textContent = 'WB–0' + ++index
    name.append(number, id === 'blank' ? 'Blank cart' : cart.name)
    if (id !== 'blank') {
      const cover = document.createElement('canvas')
      cover.width = 128
      cover.height = 96
      cover.setAttribute('aria-hidden', 'true')
      const draw = display(cover)
      exchange(cart,cart.initial,0,false).then(f => draw(f.pixels)).catch(e => report(e.message))
      button.append(cover)
    } else {
      const plus = document.createElement('span')
      plus.className = 'blank'
      plus.textContent = '+'
      button.append(plus)
    }
    button.append(name)
    button.onclick = () => select(id)
    $('library').append(button)
  }
}
function handlers() {
  for (const button of document.querySelectorAll('[data-tab]')) button.onclick = () => tab(button.dataset.tab)
  $('run').onclick = toggle
  $('step').onclick = () => { player.single(); transport() }
  $('back').onclick = () => { player.rewind(); transport() }
  $('replay').onclick = () => { report(''); player.replay(); timeline(); transport() }
  $('reset').onclick = () => { report(''); player.restart(); transport() }
  $('sound').onclick = async () => {
    try { $('sound').setAttribute('aria-pressed', await sound.toggle()) }
    catch (error) { report(error.message) }
  }
  $('save').onclick = () => download('WonderBit-' + player.frame + '.json', serialize(player.checkpoint()))
  $('export').onclick = () => download('WonderBit.wb', $('code').value)
  $('load').onclick = () => $('file').click()
  $('file').onchange = async () => {
    const file = $('file').files[0]
    $('file').value = ''
    if (!file) return
    try {
      if (file.size > 450000) throw Error('File too large')
      const text = await file.text()
      select('import', file.name.toLowerCase().endsWith('.wb') ? {cart:assemble(text)} : deserialize(text))
    } catch (error) { report(error.message) }
  }
  $('apply').onclick = async () => {
    const source = $('code').value
    $('apply').disabled = true
    try {
      const { draft, peak } = await editor.develop({ base: player.version, source, restart: $('cold').checked })
      if ($('code').value !== source) throw Error('Source changed during preview. Try again.')
      editor.publish(draft)
      $('cold').checked = false
      sync()
      $('stats').textContent = 'Applied · 24 test frames · peak ' + peak + ' cycles'
    } catch (error) { report(error.message) }
    finally { $('apply').disabled = false }
  }
  $('undo').onclick = () => {
    if (dirty() && !confirm('Discard unapplied source edits?')) return
    player.undo()
    sync()
  }
  $('original').onclick = () => {
    if (dirty() && !confirm('Discard unapplied source edits?')) return
    player.replace(carts.get(slot), true)
    sync()
  }
  $('ram').onclick = $('map').onclick = e => {
    map = e.target === $('map')
    $('ram').setAttribute('aria-pressed', !map)
    $('map').setAttribute('aria-pressed', map)
    machine()
  }
  const colors = document.createElement('canvas')
  colors.width = 16
  colors.height = 1
  const ctx = colors.getContext('2d')
  palette.forEach((value,i) => { ctx.fillStyle = '#' + value; ctx.fillRect(i,0,1,1) })
  document.querySelector('.palette').append(colors)
  $('verified').onclick = () => $('proof').showModal()
  $('demo').onclick = () => {
    $('proof').close()
    if (slot !== 'balloon') select('balloon')
    if (slot !== 'balloon' || dirty()) return
    if (player.cart.source !== carts.get(slot).source) player.replace(carts.get(slot), true)
    else player.restart()
    player.pause(false)
    tab('play')
    sync()
  }
  $('recent').onclick = () => select('import')
  $('closeProof').onclick = () => $('proof').close()
  window.addEventListener('pagehide', persist)
  document.addEventListener('visibilitychange', () => {
    player.flush()
    rendered = 0
    last = performance.now()
    if (document.hidden) persist()
  })
  window.addEventListener('beforeunload', e => {
    if (dirty()) { e.preventDefault(); e.returnValue = true }
  })
}
function loop() {
  const now = performance.now()
  if (!document.hidden) {
    if (now - last > 2000) { last = now; rendered = 0 }
    void player.pump(now)
    if (now - last >= 1000) {
      fps = Math.round(rendered * 1000 / (now - last))
      rendered = 0
      last = now
      transport()
    }
  }
  const due = player.queue[0]?.result ? Math.min(player.next, player.presentAt) : player.next
  setTimeout(loop, document.hidden ? 100 : !player.running ? 16 : Math.max(2, Math.min(10, due - now - 1)))
}
try {
  carts = await builtins()
  library()
  let active
  try {
    active = localStorage.getItem('wonderbit.active')
    imported = !!localStorage.getItem('wonderbit.import')
  } catch {}
  select(carts.has(active) || active === 'import' ? active : 'tide')
  handlers()
  last = performance.now()
  voiceInput = assistant({ player, editor, sync, report, dirty })
  loop()
} catch (error) { report(error.message) }
