import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { expect, it } from 'vitest'
import { ProviderRelayHost } from '../provider-relay-host'
import { fakeProviderRelayChannel } from '../../../provider-relay/fake-provider-relay-channel.test-fixture'
import { RelayedProviderChild } from '../../../provider-relay/relayed-provider-child'
import { relayedManagedProcess } from '../../../provider-relay/relayed-managed-process'
import { AcpAgentConnection } from '../../../acp/process/acp-agent-connection'
import { AcpRelayTurns } from '../../../acp/process/acp-relay-turns'

const ownerSource = resolve(__dirname, '../../../../../native/provider-exec/provider-exec.c')

it.each([false, true])('closes an ACP adapter and its idle serve child (detached=%s)', async (detached) => {
  const dir = await mkdtemp(join(tmpdir(), 'orca-opencode-close-probe-'))
  const owner = join(dir, 'orca-provider-exec')
  const marker = join(dir, 'owned-pids.json')
  execFileSync(process.platform === 'darwin' ? 'clang' : 'cc', ['-std=c11', '-O2', ownerSource, '-o', owner])
  const host = new ProviderRelayHost({ runtimeDir: dir, appVersion: null, entryPath: null,
    acceptsWork: () => true, onLiveCountChanged: () => {}, log: () => {} })
  const childScript = `setInterval(() => {}, 1000)`
  const agentScript = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', ${JSON.stringify(childScript)}], { stdio: 'ignore', detached: ${detached} });
    require('node:fs').writeFileSync(${JSON.stringify(marker)}, JSON.stringify({ root: process.pid, serve: child.pid }));
    require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
      const request = JSON.parse(line);
      if (request.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id,
        result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } }) + '\\n');
    });
    process.stdin.on('end', () => {});
    setInterval(() => {}, 1000);
  `
  const launch = { command: process.execPath, args: ['-e', agentScript], cwd: dir, env: {} }
  let connection: AcpAgentConnection | undefined
  try {
    const spawned = await host.spawn({ ...launch, ownerExecutable: owner }, 'opencode-probe', undefined, 'opencode')
    if (!('relayId' in spawned)) throw new Error(JSON.stringify(spawned))
    const { relayId, pid } = spawned
    const stream = new PassThrough()
    const bridge = fakeProviderRelayChannel({
      attach: () => host.attach('probe-client', { socket: stream }, relayId, 0),
      write: async (id, data) => host.write('probe-client', id, data),
      ack: async (id, seq, keepFrom) => host.ack('probe-client', id, seq, keepFrom),
      detach: async (id) => host.detach('probe-client', id)
    })
    bridge.channel.close = async (id, grace) => ({ closed: await host.close(id, grace) })
    let pending = ''
    stream.on('data', (chunk) => {
      pending += chunk.toString('utf8')
      for (;;) {
        const end = pending.indexOf('\n')
        if (end < 0) break
        const event = JSON.parse(pending.slice(0, end))
        pending = pending.slice(end + 1)
        if (event.event === 'relayExit') bridge.sink().exit(event.payload)
        else if (event.event === 'relayAckWanted') bridge.sink().ackWanted(event.payload.seq)
        else bridge.sink().line(event.event, event.payload.seq, event.payload.line)
      }
    })
    const child = new RelayedProviderChild({ channel: bridge.channel, relayId, pid, policy: () => ({ idleStopMs: 60_000, markers: [] }) })
    await child.start(0)
    child.releaseOutput()
    const managed = relayedManagedProcess(child)
    connection = new AcpAgentConnection(launch, { relayed: { managed, child, reattached: false, turns: new AcpRelayTurns() } })
    await connection.initialize()
    const pids = JSON.parse(await readFile(marker, 'utf8')) as { root: number; serve: number }
    expect(pids.root).toBeGreaterThan(0)
    expect(pids.serve).toBeGreaterThan(0)
    const alive = (pid: number) => {
      try { return execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).trim().replace(/^Z.*/, '') !== '' }
      catch { return false }
    }
    expect(alive(pids.root)).toBe(true)
    expect(alive(pids.serve)).toBe(true)
    expect(await connection.close()).toBe(true)
    await expect.poll(() => [alive(pids.root), alive(pids.serve)], { timeout: 5_000 }).toEqual([false, false])
    expect(host.list().relays).toEqual([])
    expect(host.idle()).toBe(true)
  } finally {
    await connection?.close()
    await host.dispose()
    await rm(dir, { recursive: true, force: true })
  }
}, 45_000)
