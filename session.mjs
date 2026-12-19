// Keep the API key and upstream response on the server. Only the WebRTC
// answer is needed by the browser. Local play needs no network credentials.
export async function start(sdp, profile, { key = process.env.OPENAI_API_KEY, request = fetch } = {}) {
  if (!key?.trim()) return [503, { error: 'Set OPENAI_API_KEY on the server to enable voice.' }]
  const response = await request('https://api.openai.com/v1/live/sessions', {
    method: 'POST',
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + key.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ session: profile, transport: { type: 'webrtc', sdp } }),
  })
  if (!response.ok) return [response.status, { error: 'Voice session failed. Check your API key and model access.' }]
  const { transport } = await response.json()
  if (typeof transport?.sdp !== 'string') return [502, { error: 'Missing voice session answer.' }]
  return [200, { sdp: transport.sdp }]
}
