import { exchange } from './protocol.mjs'
import { patch } from './assembler.mjs'

const HISTORY = 600
const PERIOD = 1000 / 60
const WINDOW = 12

// A short suspension must not create an unbounded simulation backlog.
const advanceClock = (deadline, now) => Math.max(deadline || now, now - 50) + PERIOD

// One immutable checkpoint owns all emulated state. The browser only schedules
// ticks, chooses inputs and retains checkpoints; it never simulates a device.
export class Player {
  constructor({ send = exchange, stream, paint, input, report }) {
    Object.assign(this, { send, stream, paint, input, report })
    this.running = false
    this.generation = 0
    this.version = 0
    this.history = []
    this.future = []
    this.replaying = false
    this.versions = []
    this.frame = 0
    this.flush()
    this.busy = false
  }
  flush() {
    this.generation++
    this.queue = []
    this.presentAt = 0
    this.next = 0
  }
  checkpoint() {
    return { cart: this.cart, state: this.state, frame: this.frame }
  }
  install({ cart, state = cart.initial, frame = 0 }, remember = false) {
    if (remember) {
      this.versions.push(this.checkpoint())
      if (this.versions.length > 32) this.versions.shift()
    } else this.versions = []
    this.version++
    this.history = []
    this.restore({ cart, state, frame })
  }
  replace(cart, cold) {
    const next = cold ? { cart } : { cart, state: patch(this.state, this.cart, cart), frame: this.frame }
    this.install(next, true)
  }
  undo() {
    const previous = this.versions.pop()
    if (!previous) throw Error('No previous version')
    this.version++
    this.history = []
    this.restore(previous)
  }
  restore({cart, state, frame}) {
    Object.assign(this, { cart, state, frame })
    this.future = []
    this.replaying = false
    this.matched = false
    this.flush()
    this.redraw = true
    this.steps = 0
  }
  restart() {
    this.history = []
    this.restore({ cart: this.cart, state: this.cart.initial, frame: 0 })
  }
  pause(value = true) {
    this.running = !value
    this.replaying = false
    this.steps = 0
    this.flush()
  }
  single() {
    if (this.running) this.pause()
    this.steps++
  }
  rewind(count = 180) {
    if (!this.history.length) return
    const n = Math.max(0, this.history.length - count)
    const future = this.history.slice(n).concat(this.future)
    this.restore(future[0].before)
    this.future = future
    this.history.length = n
    this.pause()
  }
  replay() {
    if (!this.future.length) return
    this.pause(false)
    this.replaying = true
  }
  accept(result, inspect, buttons, recorded) {
    if (!inspect) {
      this.matched = false
      if (recorded) {
        if (!recorded.after.every((value,i) => result.state[i] === value))
          throw Error('Replay diverged at frame ' + (this.frame + 1))
        this.future.shift()
        if (!this.future.length) {
          this.pause()
          this.matched = true
        }
      } else this.future = []
      this.history.push({ before: this.checkpoint(), buttons, after: result.state })
      if (this.history.length > HISTORY) this.history.shift()
      this.frame++
    }
    this.redraw = false
    this.state = result.state
    this.paint(result, inspect)
  }
  // Sample controls on the console clock, without waiting for a network
  // round trip. Only visible, ordered replies may advance the checkpoint.
  tickStream(now) {
    const first = this.queue[0]
    if (first?.result && now >= this.presentAt) {
      this.queue.shift()
      this.presentAt = advanceClock(this.presentAt, now)
      this.accept(first.result, false, first.buttons, first.recorded)
    }
    if (!this.running || !this.stream.ready || !this.stream.writable ||
        this.queue.length >= WINDOW || now < this.next) return
    const recorded = this.replaying ? this.future[this.queue.length] : null
    if (this.replaying && !recorded) return
    const buttons = recorded ? recorded.buttons : this.input()
    const generation = this.generation
    const job = { buttons, recorded }
    this.queue.push(job)
    this.next = advanceClock(this.next, now)
    this.stream.advance(this.cart, this.state, buttons, generation).then(result => {
      if (generation === this.generation) job.result = result
    }).catch(error => {
      if (generation !== this.generation) return
      this.pause()
      this.report(error.message)
    })
  }
  async pump(now) {
    if (!this.cart || this.busy) return
    if (!this.redraw && this.running && (this.stream?.ready || this.queue.length)) {
      try { this.tickStream(now) }
      catch (error) { this.pause(); this.report(error.message) }
      return
    }
    if (!this.redraw && !this.steps && (!this.running || now < this.next)) return
    const generation = this.generation
    const inspect = this.redraw
    this.busy = true
    if (!inspect) {
      if (this.steps) this.steps--
      this.next = advanceClock(this.next, now)
    }
    try {
      const recorded = this.replaying ? this.future[0] : null
      const buttons = inspect ? 0 : recorded ? recorded.buttons : this.input()
      const result = await this.send(this.cart, this.state, buttons, inspect)
      if (generation !== this.generation) return
      this.accept(result, inspect, buttons, recorded)
    } catch (error) {
      if (generation !== this.generation) return
      this.redraw = false
      this.pause()
      this.report(error.message)
    } finally {
      this.busy = false
    }
  }
}
