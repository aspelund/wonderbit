import { WIDTH, HEIGHT } from './protocol.mjs'

export const palette = [
  '10152e', '282155', '384483', '2065a0', '129abb', '46dcd6', 'adf9d6', 'fff3d4',
  'ffda69', 'ff944d', 'f14d6b', '9c3763', '885597', '793e37', 'c9763e', '75d068',
]

export function display(canvas) {
  const scale = canvas.width / WIDTH
  const screen = canvas.getContext('2d', { alpha: false })
  const buffer = document.createElement('canvas')
  buffer.width = WIDTH
  buffer.height = HEIGHT
  const ctx = buffer.getContext('2d', { alpha: false })
  const image = ctx.createImageData(WIDTH, HEIGHT)
  const colors = palette.map(hex => [0,2,4].map(i => parseInt(hex.slice(i,i+2),16)))
  screen.imageSmoothingEnabled = false
  return (pixels, x = 0) => {
    for (let i = 0; i < pixels.length; i++) {
      const color = colors[pixels[i]]
      image.data[4*i] = color[0]
      image.data[4*i+1] = color[1]
      image.data[4*i+2] = color[2]
      image.data[4*i+3] = 255
    }
    ctx.putImageData(image, 0, 0)
    screen.drawImage(buffer, x, 0, WIDTH * scale, HEIGHT * scale)
  }
}

export function preview(frames) {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * 3 * frames.length
  canvas.height = HEIGHT * 3
  // Contact sheet uses one independently scaled screen per preview.
  const part = document.createElement('canvas')
  part.width = WIDTH * 3
  part.height = HEIGHT * 3
  const draw = display(part)
  frames.forEach((f,i) => {
    draw(f.pixels)
    canvas.getContext('2d').drawImage(part, i*part.width, 0)
  })
  return canvas.toDataURL('image/png')
}

export function speaker() {
  let audio, next = 0, gain
  return {
    async toggle() {
      if (!audio) {
        audio = new AudioContext()
        gain = audio.createGain()
        gain.gain.value = 0.24
        gain.connect(audio.destination)
      } else if (audio.state === 'running') {
        await audio.suspend()
        return false
      }
      await audio.resume()
      return true
    },
    play(bytes) {
      if (audio?.state !== 'running') return
      const t = audio.currentTime
      if (next > t + 0.15) return
      if (next < t + 0.004) next = t + 0.045
      const buffer = audio.createBuffer(1, bytes.length, 24000)
      const pcm = buffer.getChannelData(0)
      for (let i = 0; i < bytes.length; i++) pcm[i] = (bytes[i] - 128) / 128
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.connect(gain)
      source.start(next)
      next += buffer.duration
    },
  }
}
