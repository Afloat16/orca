import '../dispatch/testing/unused-default-rpc-methods.test-fixture'
import { existsSync, lstatSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { sendRequest } from '../../../../cli/runtime/connection/transport'
import { shortDaemonSocketDir } from '../../../daemon/endpoint/publication/daemon-socket-endpoint-path'
import { OrcaRuntimeService } from '../../orca-runtime'
import { STATUS_METHODS } from '../methods/host-management/status'
import { readRuntimeMetadata } from './runtime-metadata'
import { OrcaRuntimeRpcServer } from './runtime-rpc'
import { createRuntimeTransportMetadata } from './runtime-rpc-socket-metadata'

it('keeps ordinary metadata discovery and authenticated CLI requests on the preferred endpoint', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rpc-ordinary-'))
  const runtime = new OrcaRuntimeService()
  const expected = createRuntimeTransportMetadata(
    directory,
    process.pid,
    process.platform,
    runtime.getRuntimeId()
  )
  const server = new OrcaRuntimeRpcServer({
    runtime,
    methods: STATUS_METHODS,
    userDataPath: directory,
    enableWebSocket: false
  })
  try {
    await server.start()
    const metadata = readRuntimeMetadata(directory)!
    expect(metadata.transports).toEqual([expected])
    if (process.platform !== 'win32') {
      expect(lstatSync(expected.endpoint).isSocket()).toBe(true)
      expect(existsSync(shortDaemonSocketDir(directory, process.getuid!()))).toBe(false)
    }
    await expect(sendRequest(metadata, 'status.get', { probe: true }, 5_000)).resolves.toMatchObject({
      ok: true,
      _meta: { runtimeId: runtime.getRuntimeId() }
    })
    await server.stop()
    if (process.platform !== 'win32') {
      expect(existsSync(expected.endpoint)).toBe(false)
    }
  } finally {
    await server.stop()
    rmSync(directory, { recursive: true, force: true })
  }
})
