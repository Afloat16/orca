// Validation-only controls; kept off the upstream PR branch.
import '../../../runtime/rpc/dispatch/testing/unused-default-rpc-methods.test-fixture'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import { OrcaRuntimeService } from '../../../runtime/orca-runtime'
import { OrcaRuntimeRpcServer } from '../../../runtime/rpc/server/runtime-rpc'
import { defineMethod } from '../../../runtime/rpc/core'
import { callPairedRuntimeEnvironment } from './runtime-environment-transport-routing'
import { closeRemoteRuntimeRequestConnection } from '../connections/runtime-environment-request-connections'

const fixture = vi.hoisted(() => ({
  environment: {
    id: 'wire-deadline-host',
    name: 'Wire deadline host',
    createdAt: 1,
    updatedAt: 1,
    pairingRevision: 1,
    lastUsedAt: null,
    runtimeId: 'runtime-one',
    endpoints: [{
      id: 'ws',
      kind: 'websocket' as const,
      label: 'WebSocket',
      endpoint: 'ws://127.0.0.1:1',
      deviceToken: 'fixture-token',
      publicKeyB64: 'fixture-key'
    }],
    preferredEndpointId: 'ws'
  },
  preparation: Promise.resolve()
}))
vi.mock('../../../../shared/remote-runtime/host-store/runtime-environment-store', async (actual) => ({
  ...(await actual<object>()),
  resolveEnvironment: async () => fixture.environment
}))
vi.mock('../managed-orcad/runtime-environment-managed-tunnel', async (actual) => ({
  ...(await actual<object>()),
  prepareManagedRuntimeRequest: async () => {
    await fixture.preparation
    return {
      environment: fixture.environment,
      before: fixture.environment,
      wokenPairingRevision: null
    }
  }
}))

it('preserves post-authentication reply budgets on one-shot and support-routed calls, without late cancelled writes', async () => {
  for (const observeOnly of [true, false]) {
    vi.useRealTimers()
    fixture.preparation = Promise.resolve()
    const directory = mkdtempSync(join(tmpdir(), 'orca-deadline-wire-'))
    const runtime = new OrcaRuntimeService()
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const preparation = Promise.withResolvers<void>()
    let writes = 0
    const server = new OrcaRuntimeRpcServer({
      runtime,
      userDataPath: directory,
      enableWebSocket: true,
      wsPort: 0,
      methods: [
        defineMethod({
          name: 'status.get', permission: 'workspace', share: 'not-shared', params: null,
          handler: () => runtime.getStatus()
        }),
        defineMethod({
          name: 'test.slow', permission: 'workspace', share: 'not-shared', params: null,
          handler: async () => {
            entered.resolve()
            await release.promise
            return { completed: true }
          }
        }),
        defineMethod({
          name: 'test.write', permission: 'workspace', share: 'not-shared', params: null,
          handler: () => { writes += 1; return { writes } }
        }),
        defineMethod({
          name: 'test.read', permission: 'workspace', share: 'not-shared', params: null,
          handler: () => ({ writes })
        })
      ]
    })
    await server.start()
    try {
      const offer = server.createPairingOffer({ address: '127.0.0.1', scope: 'runtime', name: 'Deadline validation' })
      if (!offer.available) throw new Error('Loopback pairing unavailable')
      const parsed = parsePairingCode(offer.pairingUrl)
      if (!parsed) throw new Error('Pairing offer could not be parsed')
      fixture.environment.id = observeOnly ? 'wire-one-shot' : 'wire-support-routed'
      fixture.environment.runtimeId = runtime.getRuntimeId()
      fixture.environment.endpoints = [{
        id: 'ws', kind: 'websocket', label: 'WebSocket',
        endpoint: parsed.endpoint, deviceToken: parsed.deviceToken, publicKeyB64: parsed.publicKeyB64
      }]
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
      const response = callPairedRuntimeEnvironment(
        directory, fixture.environment.id, 'test.slow', {}, 5_000, 1, undefined,
        { responseTimeoutMs: 15_000, ...(observeOnly ? { observeOnly: true as const } : {}) }
      )
      await entered.promise
      await vi.advanceTimersByTimeAsync(6_000)
      expect(await Promise.race([response.then(() => 'settled'), Promise.resolve('pending')])).toBe('pending')
      release.resolve()
      expect(await response).toMatchObject({ ok: true, result: { completed: true } })

      // Delay only managed preparation; the eventual read and any accidental write reach the real server.
      fixture.preparation = preparation.promise
      const cancellation = new AbortController()
      const reason = new Error('cancel this preparation')
      const cancelled = callPairedRuntimeEnvironment(
        directory, fixture.environment.id, 'test.write', {}, 5_000, 1, undefined,
        { signal: cancellation.signal }
      ).catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(0)
      cancellation.abort(reason)
      expect(await cancelled).toBe(reason)
      preparation.resolve()
      fixture.preparation = Promise.resolve()
      const state = await callPairedRuntimeEnvironment(
        directory, fixture.environment.id, 'test.read', {}, 5_000, 1
      )
      expect(state).toMatchObject({ ok: true, result: { writes: 0 } })
      console.log(JSON.stringify({
        route: observeOnly ? 'one-shot' : 'support-routed',
        connectBudgetMs: 5000, responseBudgetMs: 15000,
        fakeElapsedAfterHandlerMs: 6000, response: 'completed', lateWrites: writes
      }))
    } finally {
      release.resolve()
      preparation.resolve()
      fixture.preparation = Promise.resolve()
      closeRemoteRuntimeRequestConnection(fixture.environment.id)
      vi.useRealTimers()
      await server.stop()
      rmSync(directory, { recursive: true, force: true })
    }
  }
})
