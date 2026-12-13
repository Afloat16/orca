import {
  REMOTE_SERVER_UPDATE_CAPABILITY,
  REMOTE_SERVER_UPDATE_PINNED_CAPABILITY,
  REMOTE_SERVER_UPDATE_GUARDED_CAPABILITY
} from '../../../../shared/remote-runtime/host-catalog/remote-server-update'
import type {
  RemoteServerUpdateInstallMode,
  RemoteServerUpdateDownloadOptions,
  RemoteServerUpdateInstallOptions,
  RemoteServerUpdateInstallResult,
  RemoteServerUpdaterSnapshot
} from '../../../../shared/remote-runtime/host-catalog/remote-server-update'
import type { UpdateCheckOptions } from '../../../../shared/updater/update-status-types'

type MaybePromise<T> = T | Promise<T>

type RemoteServerUpdaterAdapter = {
  guardedUpdates?: true
  getSnapshot: (runtimeId: string) => MaybePromise<RemoteServerUpdaterSnapshot>
  check: (
    runtimeId: string,
    options?: UpdateCheckOptions
  ) => MaybePromise<RemoteServerUpdaterSnapshot>
  download: (
    runtimeId: string,
    options?: RemoteServerUpdateDownloadOptions
  ) => MaybePromise<RemoteServerUpdaterSnapshot>
  install: (
    runtimeId: string,
    options?: RemoteServerUpdateInstallOptions
  ) => MaybePromise<RemoteServerUpdateInstallResult>
  /** Stops admitting operations, cancels the one in flight and resolves once its work has settled. */
  close?: () => Promise<void>
}

let configuredInstallMode: RemoteServerUpdateInstallMode = 'unsupported-headless-serve'

const unavailableSnapshot = (runtimeId: string): RemoteServerUpdaterSnapshot => ({
  appVersion: process.env.ORCA_APP_VERSION ?? '0.0.0-dev',
  runtimeId,
  support: {
    installMode: configuredInstallMode,
    automatic: false,
    reason: 'updater-unavailable'
  },
  status: { state: 'idle' }
})

let configured = false
let warnedSnapshotUnavailable = false
let adapter: RemoteServerUpdaterAdapter = {
  getSnapshot: unavailableSnapshot,
  check: () => {
    throw new Error('remote_update_manual_required')
  },
  download: () => {
    throw new Error('remote_update_manual_required')
  },
  install: () => {
    throw new Error('remote_update_manual_required')
  }
}

export function configureRemoteServerUpdater(
  next: RemoteServerUpdaterAdapter,
  installMode: RemoteServerUpdateInstallMode,
  advertisesCapability = true
): void {
  adapter = next
  configuredInstallMode = installMode
  configured = advertisesCapability
}

/** Host shutdown joins the updater's in-flight work here; a host whose updater owns none resolves at once. */
export async function closeRemoteServerUpdater(): Promise<void> {
  await adapter.close?.()
}

// Why: a host without an enabled updater must not advertise updater.remote-control.v1 or updater.pinned-version.v1.
export function isRemoteServerUpdaterConfigured(): boolean {
  return configured
}

export function supportsGuardedRemoteServerUpdates(): boolean {
  return configured && adapter.guardedUpdates === true
}

// Why: status.get and updater.getStatus await this; an updater that fails to load (#53031) must degrade to unavailable, not fail them.
export async function getRemoteServerUpdaterSnapshot(
  runtimeId: string
): Promise<RemoteServerUpdaterSnapshot> {
  try {
    return await adapter.getSnapshot(runtimeId)
  } catch (error) {
    // Why: the updater import rejection is cached, so this would repeat on every status read until restart.
    if (!warnedSnapshotUnavailable) {
      warnedSnapshotUnavailable = true
      console.warn('[updater] updater snapshot unavailable:', error)
    }
    return unavailableSnapshot(runtimeId)
  }
}

export async function checkRemoteServerUpdater(
  runtimeId: string,
  options?: UpdateCheckOptions
): Promise<RemoteServerUpdaterSnapshot> {
  return options ? await adapter.check(runtimeId, options) : await adapter.check(runtimeId)
}

export async function downloadRemoteServerUpdater(
  runtimeId: string,
  options?: RemoteServerUpdateDownloadOptions
): Promise<RemoteServerUpdaterSnapshot> {
  if (options?.expectedVersion !== undefined && !supportsGuardedRemoteServerUpdates()) {
    throw new Error('remote_update_restart_consent_unsupported')
  }
  return options ? await adapter.download(runtimeId, options) : await adapter.download(runtimeId)
}

export async function installRemoteServerUpdater(
  runtimeId: string,
  options?: RemoteServerUpdateInstallOptions
): Promise<RemoteServerUpdateInstallResult> {
  if (options?.restartConsent && !supportsGuardedRemoteServerUpdates()) {
    throw new Error('remote_update_restart_consent_unsupported')
  }
  return options ? await adapter.install(runtimeId, options) : await adapter.install(runtimeId)
}

export function remoteUpdaterCapabilityMask(): number {
  return configured ? (supportsGuardedRemoteServerUpdates() ? 3 : 1) : 0
}

export function allowsRemoteUpdaterCapability(capability: string, mask: number): boolean {
  return (
    (capability !== REMOTE_SERVER_UPDATE_CAPABILITY || mask > 0) &&
    (capability !== REMOTE_SERVER_UPDATE_PINNED_CAPABILITY || mask > 0) &&
    (capability !== REMOTE_SERVER_UPDATE_GUARDED_CAPABILITY || mask === 3)
  )
}
