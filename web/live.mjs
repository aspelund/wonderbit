import { director } from './events.mjs'

async function offer(pc) {
  await pc.setLocalDescription(await pc.createOffer())
  if (pc.iceGatheringState !== 'complete')
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Network negotiation timed out')), 10000)
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState !== 'complete') return
        clearTimeout(timeout)
        resolve()
      }
    })
  const sdp = pc.localDescription.sdp
  if (!/H264/i.test(sdp)) throw Error('Use a browser with H.264 video support, such as Chrome.')
  return sdp
}

export function connect({ canvas, audio, apply, status, report, transcript }) {
  const pc = new RTCPeerConnection()
  const channel = pc.createDataChannel('oai-events')
  const abort = new AbortController()
  let mic,
    video,
    ended = false,
    closing = false,
    ready = false,
    timer
  function send(event) {
    if (ended || (closing && event.type !== 'session.close')) return
    channel.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }))
  }
  const receive = director(apply, send, report)
  function stopMedia() {
    mic?.stop()
    video?.stop()
    audio.srcObject = null
  }
  function finish(message) {
    if (ended) return
    ended = true
    clearTimeout(timer)
    abort.abort()
    stopMedia()
    channel.close()
    pc.close()
    status('offline')
    if (message) report(message)
  }
  function close() {
    if (ended || closing) return
    if (!ready || channel.readyState !== 'open') return finish()
    closing = true
    status('closing')
    stopMedia()
    send({ type: 'session.close' })
    timer = setTimeout(() => finish('Disconnected without final confirmation.'), 7000)
  }
  channel.onclose = () => finish('Session disconnected.')
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') finish('WebRTC connection failed.')
  }
  pc.ontrack = ({ track }) => {
    if (ended || closing || track.kind !== 'audio') return
    audio.srcObject = new MediaStream([track])
    audio.play().catch(() => {
      if (!closing && !ended) report('Enable audio playback in this browser.')
    })
  }
  channel.onmessage = async ({ data }) => {
    if (ended) return
    try {
      const event = JSON.parse(data)
      if (event.type === 'session.closed') return finish()
      if (closing) return
      if (event.type === 'session.started') {
        ready = true
        clearTimeout(timer)
        if (sender.currentDirection !== 'sendonly') throw Error('OpenAI did not accept the stage video.')
        video = canvas.captureStream(12).getVideoTracks()[0]
        await sender.sender.replaceTrack(video)
        if (closing || ended) return
        status('live')
      } else if (['session.input_transcript.delta', 'session.output_transcript.delta'].includes(event.type)) {
        transcript(event)
      } else if (event.type === 'error' && !ready) finish(event.error.message)
      else await receive(event)
    } catch (error) {
      report(error.message)
      close()
    }
  }
  let sender
  async function begin() {
    status('connecting')
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    })
    mic = stream.getAudioTracks()[0]
    if (ended) return mic.stop()
    mic.onended = close
    pc.addTrack(mic, stream)
    sender = pc.addTransceiver('video', { direction: 'sendonly' })
    const body = await offer(pc)
    const result = await fetch('/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp' },
      body,
      signal: abort.signal,
    })
    const answer = await result.json()
    if (!result.ok) throw Error(answer.error)
    timer = setTimeout(() => finish('Live session timed out.'), 20000)
    await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
  }
  begin().catch((error) =>
    finish(error.name === 'NotAllowedError' ? 'Allow microphone access to use voice.' : error.message),
  )
  return {
    close,
    mute(value) {
      if (mic) mic.enabled = !value
    },
  }
}
