import { App } from '@modelcontextprotocol/ext-apps'

const app = new App({ name: 'Local cancellation fixture', version: '1' }, {}, { autoResize: false })
const errors: string[] = []
const status = document.querySelector<HTMLElement>('#status')!
const errorBox = document.querySelector<HTMLElement>('#error')!
const start = document.querySelector<HTMLButtonElement>('#start')!
const cancel = document.querySelector<HTMLButtonElement>('#cancel')!
let abort: AbortController | undefined
app.onerror = (error) => {
  errors.push(error.message)
  errorBox.hidden = false
  errorBox.textContent = error.message
  status.textContent = 'The SDK received a reply for a cancelled request.'
}
await app.connect()
status.textContent = 'Connected to the production Orca MCP App host.'
start.onclick = () => {
  abort = new AbortController()
  status.textContent = 'The provider request is pending.'
  start.disabled = true
  cancel.disabled = false
  void app.callServerTool({ name: 'delayed-fixture', arguments: {} }, { signal: abort.signal }).catch(() => {})
}
cancel.onclick = async () => {
  abort?.abort(new Error('Cancelled by the fixture user'))
  cancel.disabled = true
  await app.callServerTool({ name: 'barrier', arguments: {} })
  status.textContent = 'Cancelled. The provider is still finishing.'
  document.body.dataset.cancelled = 'true'
}
Object.assign(window, {
  async verifyCompletion() {
    await app.callServerTool({ name: 'barrier', arguments: {} })
    if (errors.length === 0) status.textContent = 'Cancelled reply discarded. Live requests still work.'
    document.body.dataset.complete = 'true'
    return { errors, status: status.textContent }
  }
})
