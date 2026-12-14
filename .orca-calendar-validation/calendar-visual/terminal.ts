import { Terminal } from '@xterm/xterm'
import fixture from '@orca-fixture/output'

const terminal = new Terminal({
  cols: 100, rows: 18, convertEol: true, cursorBlink: false, disableStdin: true,
  fontSize: 14, fontFamily: 'monospace', scrollback: 0
})
terminal.open(document.querySelector<HTMLElement>('#terminal')!)
await document.fonts.ready
await new Promise<void>(resolve => terminal.write(
  '$ orca calendar suggest-time --with sam@example.test --duration 30m\r\n' +
  '  --to 2026-11-03T17:00:00Z\r\n\r\n' + fixture.output + '\r\n', resolve
))
Object.assign(window, { calendarProof: fixture })
document.body.dataset.ready = 'true'
