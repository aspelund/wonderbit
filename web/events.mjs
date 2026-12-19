// The server disables parallel calls. Return one matched output and, when
// available, a contact sheet before continuing the delegated response.
export function director(apply, send, report) {
  const handled = new Set()
  return async (envelope) => {
    if (envelope.type === 'error') return report(envelope.error.message)
    if (envelope.type !== 'response.event') return
    const event = envelope.event
    if (event.type === 'response.failed') return report(event.response.error?.message || 'Direction failed')
    const call = event.item
    if (
      event.type !== 'response.output_item.done' ||
      call?.type !== 'function_call' ||
      !call.call_id ||
      handled.has(call.call_id)
    )
      return
    handled.add(call.call_id)
    let result, image
    try {
      const value = apply(JSON.parse(call.arguments), call.name)
      const data = value instanceof Promise ? await value : value
      ;({ image, ...result } = data)
    } catch (error) {
      result = { rejected: error.message }
      report(error.message)
    }
    send({
      type: 'response.item.create',
      item: {
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify(result),
      },
    })
    if (image)
      send({
        type: 'response.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_image', image_url: image, detail: 'low' }],
        },
      })
    send({ type: 'response.create' })
  }
}
