import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const root = resolve(process.env.ORCA_MCP_REPLAY_ROOT ?? join(import.meta.dirname, '../orca-next'))
const require = createRequire(join(root, 'package.json'))
const { build } = require('esbuild')
const sourcePath = 'src/renderer/src/components/native-chat/mcp-apps/mcp-app-host.ts'
const baseline = '0e1c9341d879a778cd1dacd2be69f1cb47b08205'
const mode = process.argv[2] ?? 'fixed'
const output = join(import.meta.dirname, 'mcp-cancellation', mode)
await mkdir(output, { recursive: true })
await build({
  ...(mode === 'baseline'
    ? { stdin: { contents: execFileSync('git', ['show', `${baseline}:${sourcePath}`], { cwd: root, encoding: 'utf8' }), resolveDir: dirname(join(root, sourcePath)), sourcefile: 'mcp-app-host.ts', loader: 'ts' } }
    : { entryPoints: [join(root, sourcePath)] }),
  outfile: join(output, 'host.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24'
})
const { createMcpAppHost } = await import(pathToFileURL(join(output, 'host.mjs')))
const context = {
  theme: 'dark', styles: { variables: {} }, displayMode: 'inline', availableDisplayModes: ['inline'],
  containerDimensions: { width: 640, maxHeight: 2000 }, platform: 'desktop', locale: 'en',
  timeZone: 'UTC', userAgent: 'orca-fixture', deviceCapabilities: { touch: false, hover: true }
}
const reports = []
{
  const replies = []
  const old = Promise.withResolvers()
  const next = Promise.withResolvers()
  const other = Promise.withResolvers()
  const host = createMcpAppHost({
    appVersion: 'fixture', csp: undefined, hostContext: () => context,
    post: (message) => replies.push(message),
    callTool: (name) => name === 'old' ? old.promise : name === 'next' ? next.promise : other.promise,
    readResource: async () => ({}), openLink: async () => {},
    onSizeChanged: () => {}, onRequestTeardown: () => {}
  })
  host.receive({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 0 } })
  host.receive({ jsonrpc: '2.0', id: 0, method: 'tools/call', params: { name: 'old' } })
  host.receive({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 0 } })
  host.receive({ jsonrpc: '2.0', id: 0, method: 'tools/call', params: { name: 'next' } })
  host.receive({ jsonrpc: '2.0', id: '0', method: 'tools/call', params: { name: 'other' } })
  host.receive({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: '0' } })
  old.resolve({ content: [{ type: 'text', text: 'obsolete request' }] })
  await old.promise
  next.resolve({ content: [{ type: 'text', text: 'current request' }] })
  other.reject(new Error('cancelled string ID'))
  await Promise.allSettled([next.promise, other.promise])
  host.receive({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 0 } })
  if (mode === 'fixed') {
    assert.deepEqual(replies, [{ jsonrpc: '2.0', id: 0, result: { content: [{ type: 'text', text: 'current request' }] } }])
  } else {
    assert.equal(replies.length, 3)
    assert.deepEqual(replies.map((reply) => reply.id), [0, 0, '0'])
  }
  host.dispose()
  reports.push({ directWire: 'cancel-before-admission, cancellation-before-completion, same-ID replacement, numeric/string IDs, cancellation-after-completion', replies })
}
for (const [label, relative] of [
  ['ext-apps-1.7.5', 'sdk/node_modules/ext-apps-v1/dist/src/app.js'],
  ['ext-apps-2.0.4', 'sdk/node_modules/@modelcontextprotocol/ext-apps/dist/src/app.js']
]) {
  const { App } = await import(pathToFileURL(join(import.meta.dirname, relative)))
  const gates = new Map()
  const errors = []
  const wire = []
  const app = new App({ name: 'orca-cancellation-fixture', version: '1' }, {}, { autoResize: false })
  app.onerror = (error) => errors.push(error.message)
  let host
  const transport = {
    start: async () => {},
    send: async (message) => { wire.push({ from: 'app', message }); host.receive(message) },
    close: async () => host.dispose()
  }
  host = createMcpAppHost({
    appVersion: 'fixture', csp: undefined, hostContext: () => context,
    post: (message) => { wire.push({ from: 'host', message }); queueMicrotask(() => transport.onmessage?.(message)) },
    callTool: (name) => gates.get(name)?.promise ?? Promise.resolve({ content: [{ type: 'text', text: 'live result' }] }),
    readResource: async () => ({ contents: [] }), openLink: async () => {},
    onSizeChanged: () => {}, onRequestTeardown: () => {}
  })
  await app.connect(transport)
  const success = Promise.withResolvers()
  const failure = Promise.withResolvers()
  gates.set('cancel-success', success)
  gates.set('cancel-failure', failure)
  const first = new AbortController()
  const second = new AbortController()
  const successfulRequest = app.callServerTool({ name: 'cancel-success', arguments: {} }, { signal: first.signal }).catch((error) => error)
  const failingRequest = app.callServerTool({ name: 'cancel-failure', arguments: {} }, { signal: second.signal }).catch((error) => error)
  first.abort(new Error('fixture cancelled success'))
  second.abort(new Error('fixture cancelled failure'))
  assert.match((await successfulRequest).message, /fixture cancelled success/)
  assert.match((await failingRequest).message, /fixture cancelled failure/)
  success.resolve({ content: [{ type: 'text', text: 'late result' }] })
  failure.reject(new Error('late server failure'))
  await new Promise(setImmediate)
  const lateErrors = errors.splice(0)
  assert.deepEqual(await app.callServerTool({ name: 'live', arguments: {} }), { content: [{ type: 'text', text: 'live result' }] })
  const busy = Promise.withResolvers()
  gates.set('busy', busy)
  const cancellations = []
  for (let index = 0; index < 16; index += 1) {
    const abort = new AbortController()
    const request = app.callServerTool({ name: 'busy', arguments: {} }, { signal: abort.signal }).catch((error) => error)
    abort.abort(new Error('fixture cancelled busy request'))
    cancellations.push(request)
  }
  await Promise.all(cancellations)
  await assert.rejects(app.callServerTool({ name: 'live', arguments: {} }), /Too many requests in flight/)
  busy.resolve({ content: [] })
  await new Promise(setImmediate)
  const budgetLateErrors = errors.splice(0)
  assert.deepEqual(await app.callServerTool({ name: 'live', arguments: {} }), { content: [{ type: 'text', text: 'live result' }] })
  await app.close()
  if (mode === 'baseline') {
    assert.equal(lateErrors.length, 2)
    assert.equal(budgetLateErrors.length, 16)
    assert.ok([...lateErrors, ...budgetLateErrors].every((message) => /unknown message ID/.test(message)))
  } else {
    assert.deepEqual(lateErrors, [])
    assert.deepEqual(budgetLateErrors, [])
  }
  reports.push({ sdk: label, lateErrors, budgetLateErrors, liveRequest: 'passed', cancelledWorkBudget: 'passed', settledWorkReleasesBudget: 'passed' })
  await writeFile(join(output, `${label}-wire.json`), `${JSON.stringify(wire, null, 2)}\n`)
}
const report = { mode, baseline, node: process.version, reports }
await writeFile(join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report, null, 2))
