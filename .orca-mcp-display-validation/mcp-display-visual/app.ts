import { App } from '@modelcontextprotocol/ext-apps'

const app = new App({ name: 'ticket-display-fixture', version: '1.0.0' }, {})
app.onteardown = async () => ({})
app.onerror = (error) => { document.querySelector('#status')!.textContent = String(error) }
await app.connect()
document.querySelector('#status')!.textContent = 'Ready: interactive ticket'
