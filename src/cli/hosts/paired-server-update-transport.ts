import {
  getPreferredPairingOffer,
  type KnownRuntimeEnvironment
} from '../../shared/remote-runtime/host-catalog/runtime-environments'
import { encodePairingOffer } from '../../shared/remote-runtime/pairing/pairing'
import {
  REMOTE_SERVER_UPDATE_PINNED_CAPABILITY,
  REMOTE_SERVER_UPDATE_GUARDED_CAPABILITY,
  type RemoteServerUpdateRestartImpact,
  type RemoteServerUpdaterSnapshot
} from '../../shared/remote-runtime/host-catalog/remote-server-update'
import type { RuntimeStatus } from '../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RemoteServerUpdateTransport } from '../../shared/remote-runtime/host-updates/remote-server-update-coordinator'
import { RuntimeClient } from '../runtime/client'
import { RuntimeClientError, RuntimeRpcFailureError } from '../runtime/connection/types'
import { resolveEnvironment } from '../runtime/pairing/environments'

export function pairedServerUpdateTransport(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  targetVersion: string,
  confirmedRestart: boolean
) {
  const client = new RuntimeClient(
    userDataPath,
    15_000,
    encodePairingOffer(getPreferredPairingOffer(environment)),
    null
  )
  const pairingRevision = environment.pairingRevision ?? environment.createdAt
  let runtimeId: string | null = null
  let refusal: RuntimeClientError | null = null
  const refuse = (error: RuntimeClientError): never => {
    refusal = error
    throw error
  }
  const assertPairingCurrent = async () => {
    const current = await resolveEnvironment(userDataPath, environment.id).catch((error: unknown) =>
      refuse(
        error instanceof RuntimeClientError
          ? error
          : new RuntimeClientError(
              'runtime_environment_unavailable',
              'The saved server could not be read. Check its version before retrying.'
            )
      )
    )
    if ((current.pairingRevision ?? current.createdAt) !== pairingRevision) {
      refuse(
        new RuntimeClientError(
          'runtime_environment_changed',
          'This server was re-paired during the update. Check its version before retrying.'
        )
      )
    }
  }
  const call = async <T>(
    method: string,
    params?: unknown,
    timeoutMs = 15_000,
    pinned = false,
    onDispatch?: () => void
  ) => {
    await assertPairingCurrent()
    const response = await client.call<T>(method, params, {
      timeoutMs,
      ...(pinned
        ? {
            requestSelection: {
              onDispatch,
              paramsForStatus: (value: unknown) => {
                if (
                  !value ||
                  typeof value !== 'object' ||
                  !('runtimeId' in value) ||
                  value.runtimeId !== runtimeId
                ) {
                  refuse(
                    new RuntimeClientError(
                      'runtime_environment_changed',
                      'The server restarted during the update. Check its version before retrying.'
                    )
                  )
                }
                return params
              }
            }
          }
        : {})
    })
    await assertPairingCurrent()
    return response.result
  }
  const transport: RemoteServerUpdateTransport = {
    getRuntimeStatus: (_id, timeoutMs) => call<RuntimeStatus>('status.get', undefined, timeoutMs),
    getUpdaterStatus: (_id, timeoutMs) =>
      call<RemoteServerUpdaterSnapshot>('updater.getStatus', undefined, timeoutMs),
    check: async (_id, options) => {
      const checked = await call<RemoteServerUpdaterSnapshot>(
        'updater.check',
        {
          ...options,
          targetTag: `v${targetVersion.replace(/^v/i, '')}`
        },
        undefined,
        true
      )
      if (checked.pinnedVersion !== targetVersion) {
        throw new RuntimeClientError(
          'remote_update_version_mismatch',
          'The server did not pin the requested version. Update it manually before retrying.'
        )
      }
      return checked
    },
    download: () =>
      call<RemoteServerUpdaterSnapshot>(
        'updater.download',
        { expectedVersion: targetVersion },
        undefined,
        true
      ),
    install: async (_id, options) => {
      const impact = await call<RemoteServerUpdateRestartImpact>(
        'updater.restartImpact',
        undefined,
        undefined,
        true
      )
      if (
        !Array.isArray(impact.chats) ||
        !Array.isArray(impact.terminalPtyIds) ||
        !Array.isArray(impact.plainSshTerminals) ||
        typeof impact.revision !== 'string' ||
        !/^\d+$/.test(impact.revision)
      ) {
        throw new RuntimeClientError(
          'remote_update_impact_unavailable',
          'The server could not report what its restart would stop. Update it manually.'
        )
      }
      if (
        !confirmedRestart &&
        (impact.chats.length || impact.terminalPtyIds.length || impact.plainSshTerminals?.length)
      ) {
        refusal = new RuntimeClientError(
          'remote_server_update_deferred',
          'Update downloaded but restart deferred: it would stop chats or terminals. Re-run with --force --yes to accept ending that work.',
          {
            environmentId: environment.id,
            outcome: 'deferred',
            targetVersion,
            restartImpact: impact
          }
        )
        throw refusal
      }
      if (options?.expectedVersion !== targetVersion) {
        throw new RuntimeClientError(
          'remote_update_version_mismatch',
          'The staged update no longer matches the requested version.'
        )
      }
      let dispatched = false
      try {
        return await call(
          'updater.install',
          {
            ...options,
            restartConsent: {
              revision: impact.revision,
              chatSessionIds: confirmedRestart ? impact.chats.map((chat) => chat.sessionId) : [],
              terminalPtyIds: confirmedRestart ? impact.terminalPtyIds : [],
              plainSshTargetIds: confirmedRestart
                ? impact.plainSshTerminals.map((terminal) => terminal.targetId)
                : []
            }
          },
          undefined,
          true,
          () => {
            dispatched = true
          }
        )
      } catch (error) {
        if (
          !refusal &&
          error instanceof RuntimeRpcFailureError &&
          error.code === 'remote_update_restart_impact_changed'
        ) {
          refuse(
            new RuntimeClientError(
              'remote_server_update_deferred',
              'Restart deferred because work changed after its impact was checked. Check the server before retrying.',
              { environmentId: environment.id, outcome: 'deferred', targetVersion }
            )
          )
        }
        if (!refusal && dispatched && !(error instanceof RuntimeRpcFailureError)) {
          refuse(
            new RuntimeClientError(
              'remote_server_update_unconfirmed',
              'The install reply was not received. The server may still update. Check its version before retrying.',
              { environmentId: environment.id, outcome: 'unconfirmed', targetVersion }
            )
          )
        }
        throw error
      }
    },
    wait: async (milliseconds) => {
      if (refusal) {
        throw refusal
      }
      await new Promise((resolve) => setTimeout(resolve, milliseconds))
    },
    fencesRuntimeId: true
  }
  return {
    transport,
    pin: (status: RuntimeStatus) => {
      if (
        !status.capabilities?.includes(REMOTE_SERVER_UPDATE_PINNED_CAPABILITY) ||
        !status.capabilities?.includes(REMOTE_SERVER_UPDATE_GUARDED_CAPABILITY)
      ) {
        throw new RuntimeClientError(
          'incompatible_runtime',
          status.hostPlatform === 'darwin'
            ? 'macOS server updates can restart other Orca profiles. Update Orca locally on that server.'
            : 'This paired server cannot enforce the requested version and restart consent. Update Orca there manually first.'
        )
      }
      runtimeId = status.runtimeId
    },
    refusal: () => refusal
  }
}
