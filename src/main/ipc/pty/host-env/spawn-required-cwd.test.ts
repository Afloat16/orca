import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { resolveTerminalStartupCwd } from '../../../../shared/shell/launch/terminal-startup-cwd'
import { resolvePtySpawnStartupTarget } from './spawn-startup-target'
import { validateWorkingDirectory } from '../../../providers/working-directory/validation'

it('keeps a required start folder after it disappears so the provider refuses it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-required-cwd-'))
  try {
    const cwd = join(root, 'app')
    await mkdir(cwd)
    await rm(cwd, { recursive: true })
    const target = await resolvePtySpawnStartupTarget({
      worktreeId: `repo::${root}`,
      cwd,
      requireCwd: true,
      sessionId: undefined,
      shellOverride: undefined,
      projectRuntimeSource: { kind: 'sent', projectRuntime: undefined },
      preAdopted: false,
      getSettings: undefined,
      resolveStartupCwd: (_id, requested, fallback) =>
        resolveTerminalStartupCwd(root, requested, fallback)
    })
    expect(target.cwd).toBe(cwd)
    expect(target.startupCwdFallback).toBeUndefined()
    await expect(validateWorkingDirectory(target.cwd ?? '')).rejects.toThrow('does not exist')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
