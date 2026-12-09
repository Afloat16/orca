import type { Dirent } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { wslGatedStat } from '../../../native-chat/transcript-filesystem/wsl-transcript-fs-access'
import { throwIfAiVaultScanCancelled } from '../../scan-lifecycle/ai-vault-scan-cancellation'
import { isWslUncPath } from '../../../../shared/file-access/wsl-paths'
import { waitForPromiseWithSignal } from '../../../../shared/concurrency/abort-signal-reason'
import type { AiVaultScanIssue } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { WslTranscriptFsError } from '../../../native-chat/transcript-filesystem/wsl-transcript-fs-error'
import { isMissingTranscriptPathError } from '../../discovery/session-path-absence'
import { recordSessionScanIssue, scanIssueTextFromError } from '../../parsing/session-scan-issues'

export function claudeProjectDirectoryIssueSink(
  issues: AiVaultScanIssue[],
  strictErrors = false
): (path: string, error: unknown) => void {
  return (path, error) => {
    if (
      error instanceof WslTranscriptFsError ||
      (strictErrors && !isMissingTranscriptPathError(error))
    ) {
      throw error
    }
    if (!isMissingTranscriptPathError(error)) {
      recordSessionScanIssue(issues, { agent: 'claude', path, ...scanIssueTextFromError(error) })
    }
  }
}

/** Follow only the project buckets directly below a Claude projects root. */
export async function claudeProjectDirectoryNames(
  rootDir: string,
  entries: readonly Dirent[],
  include: (name: string) => boolean,
  refused: (path: string, error: unknown) => void,
  signal?: AbortSignal
): Promise<Set<string>> {
  const candidates = entries.filter(
    (entry) => (entry.isDirectory() || entry.isSymbolicLink()) && include(entry.name)
  )
  if (!candidates.some((entry) => entry.isSymbolicLink())) {
    return new Set(candidates.map((entry) => entry.name))
  }
  const names = new Set<string>()
  const seen = new Set<string>()
  const wsl = isWslUncPath(rootDir)
  // Prefer a real bucket over its aliases so existing transcript paths stay stable.
  for (const entry of candidates.sort(
    (left, right) =>
      Number(left.isSymbolicLink()) - Number(right.isSymbolicLink()) ||
      (left.name < right.name ? -1 : left.name > right.name ? 1 : 0)
  )) {
    throwIfAiVaultScanCancelled(signal)
    const path = join(rootDir, entry.name)
    try {
      let key = path
      if (entry.isSymbolicLink() || wsl) {
        const target = await wslGatedStat(path, 'scan', signal)
        throwIfAiVaultScanCancelled(signal)
        if (!target.isDirectory()) {
          continue
        }
        if (
          Number.isSafeInteger(target.dev) &&
          Number.isSafeInteger(target.ino) &&
          target.ino > 0
        ) {
          key = `${target.dev}:${target.ino}`
        }
      }
      if (!wsl) {
        key = await waitForPromiseWithSignal(realpath(path), signal)
      }
      if (!seen.has(key)) {
        seen.add(key)
        names.add(entry.name)
      }
    } catch (error) {
      throwIfAiVaultScanCancelled(signal)
      refused(path, error)
    }
  }
  return names
}
