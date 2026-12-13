import {
  assertExpectedRemoteUpdateVersion,
  type RemoteServerUpdateRestartConsent
} from '../../../shared/remote-runtime/host-catalog/remote-server-update'
import type { UpdateStatus } from '../../../shared/updater/update-status-types'
import { holdUpdateRestartWorkAdmission } from './update-restart-work-admission'
import { assertRemoteUpdateRestartConsent } from './remote-update-restart-consent'
import { UpdaterCheckState } from './updater-check-state'

export abstract class UpdaterRemoteInstallSupport extends UpdaterCheckState {
  private remoteUpdateInstallGuard: {
    version: string
    consent: RemoteServerUpdateRestartConsent
    release: () => void
  } | null = null

  protected beginRemoteUpdateInstallGuard(
    version: string,
    consent: RemoteServerUpdateRestartConsent
  ): void {
    // A Mac installation can stop other profiles' servers, outside this host's impact report.
    if (process.platform === 'darwin') {
      throw new Error('remote_update_restart_consent_unsupported')
    }
    this.remoteUpdateInstallGuard = {
      version,
      consent: {
        revision: consent.revision,
        chatSessionIds: [...consent.chatSessionIds],
        terminalPtyIds: [...consent.terminalPtyIds],
        plainSshTargetIds: [...consent.plainSshTargetIds]
      },
      release: holdUpdateRestartWorkAdmission()
    }
    try {
      assertRemoteUpdateRestartConsent(this.remoteUpdateInstallGuard.consent)
    } catch (error) {
      this.releaseRemoteUpdateInstallGuard()
      throw error
    }
  }

  protected releaseRemoteUpdateInstallGuard(): void {
    this.remoteUpdateInstallGuard?.release()
    this.remoteUpdateInstallGuard = null
  }

  protected canProceedWithRemoteInstall(version: string): boolean {
    const guard = this.remoteUpdateInstallGuard
    if (guard) {
      try {
        assertExpectedRemoteUpdateVersion(guard.version, version, this.getPendingInstallVersion())
        assertRemoteUpdateRestartConsent(guard.consent)
      } catch {
        this.resetQuitForUpdateState()
        this.sendToMainWindow('updater:quitAndInstallAborted')
        this.sendInstallFailureStatus({
          state: 'error',
          version,
          retryAction: 'install',
          message:
            'Restart deferred because the confirmed work or update version changed. Check the server before retrying.'
        })
        return false
      }
    }
    return true
  }

  protected abstract getPendingInstallVersion(): string
  protected abstract resetQuitForUpdateState(): void
  protected abstract sendInstallFailureStatus(status: UpdateStatus): void
}
