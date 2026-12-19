// Feed controller input to the real core and mux its indexed video and PCM.
// No screen recorder, simulated graphics or browser timing involved.
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { openEngine } from '../engines.mjs'
import { assemble } from '../web/assembler.mjs'
import { request, parse, WIDTH, HEIGHT } from '../web/protocol.mjs'
import { palette } from '../web/media.mjs'

const dir = await mkdtemp(join(tmpdir(), 'wonderbit-'))
const core = openEngine(process.env.WONDERBIT_ENGINE, process.env.WONDERBIT_CHECK === '1')
const colors = palette.map(hex => Buffer.from(hex, 'hex'))
const video = [], audio = []
const steer = (dx, dy) => (dx < -1 ? 1 : dx > 1 ? 2 : 0) | (dy < -1 ? 4 : dy > 1 ? 8 : 0)

async function play(id, frames, input) {
  const cart = assemble(await readFile(new URL('../carts/' + id + '.wb', import.meta.url), 'utf8'))
  let state = cart.initial
  for (let i=0;i<frames;i++) {
    const f = parse(await core.run(request(cart, state, input(state, i))))
    if (f.exhausted) throw Error('Watchdog in ' + id)
    state = f.state
    const rgb = Buffer.alloc(WIDTH * HEIGHT * 3)
    f.pixels.forEach((value,i) => rgb.set(colors[value],i*3))
    video.push(rgb)
    audio.push(f.pcm)
  }
}

try {
  await play('tide', 240, (s,n) => n < 28 ? 0 : steer(s[198]-4-s[0], s[199]-4-s[1]))
  await play('orbit', 180, s => steer(31-s[192],s[199]-s[193]))
  await play('garden', 240, (_,n) => n % 15 ? 0 : [2,16,8,2,16,2,2,4,16,2,8,2,16,2,2,16][n/15])
  await play('balloon', 180, (s,n) => steer(56+Math.sin(n/40)*36-s[0],36+Math.sin(n/27)*20-s[1]))
  const v = join(dir,'video.rgb'), a = join(dir,'sound.raw')
  await writeFile(v,Buffer.concat(video))
  await writeFile(a,Buffer.concat(audio))
  execFileSync('ffmpeg', ['-nostdin','-v','error','-y',
    '-f','rawvideo','-pix_fmt','rgb24','-s','128x96','-r','60','-i',v,
    '-f','u8','-ar','24000','-ac','1','-i',a,
    '-vf','scale=768:576:flags=neighbor,format=yuv420p',
    '-c:v','libx264','-preset','fast','-crf','15','-c:a','aac','-b:a','96k',
    '-movflags','+faststart',process.argv[2] ?? 'evidence/WonderBit.mp4'])
} finally {
  core.stop()
  await rm(dir,{recursive:true,force:true})
}
