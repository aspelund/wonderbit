import test from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../session.mjs'

test('voice is optional and an absent key causes no network call', async () => {
  const request = () => assert.fail('unexpected network request')
  const [status] = await start('offer', {}, { key: '', request })
  assert.equal(status, 503)
})

test('voice passes only the WebRTC answer back to the browser', async () => {
  const profile = { model: 'test' }
  const key = 'fixture'
  const request = async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/live/sessions')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers.Authorization, 'Bearer ' + key)
    assert.deepEqual(JSON.parse(init.body), { session: profile, transport: { type: 'webrtc', sdp: 'offer' } })
    return Response.json({ transport: { sdp: 'answer' }, internal: 'private' })
  }
  assert.deepEqual(await start('offer', profile, { key, request }), [200, { sdp: 'answer' }])
})

test('voice does not forward upstream errors or unexpected response data', async () => {
  for (const status of [200, 401, 429]) {
    const request = async () => Response.json({ error: 'private' }, { status })
    const [code, body] = await start('offer', {}, { key: 'fixture', request })
    assert.equal(code, status === 200 ? 502 : status)
    assert.doesNotMatch(JSON.stringify(body), /private/)
  }
})
