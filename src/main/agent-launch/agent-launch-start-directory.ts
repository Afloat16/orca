import { requireWorkspaceStartDir } from '../../shared/agent-launch/contracts/workspace-start-dir'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  isDescendantOrEqualAsync,
  normalizeExistingPath
} from '../filesystem/local-file-io/filesystem-path-containment'
import { requireRuntimeFileProvider } from '../runtime/files/file-target'
import { resolveRuntimeAuthorizedPath } from '../runtime/files/chat-scratch-file-root'
import { joinWorktreeRelativePath } from '../runtime/files/paths/runtime-relative-paths'

/** Resolve only on the workspace's host, after setup may have created the folder. */
export async function resolveAgentStartDirectory(
  runtime: Pick<OrcaRuntimeService, 'resolveRuntimeFileTarget' | 'requireStore'>,
  worktree: string,
  startDir: string
): Promise<string> {
  const relative = requireWorkspaceStartDir(startDir)
  const target = await runtime.resolveRuntimeFileTarget(worktree)
  const provider = requireRuntimeFileProvider(target, runtime)
  const [root, cwd] = await Promise.all([
    normalizeExistingPath(target.worktree.path),
    resolveRuntimeAuthorizedPath(
      joinWorktreeRelativePath(target.worktree.path, relative),
      runtime.requireStore()
    )
  ])
  if (!(await isDescendantOrEqualAsync(cwd, root))) {
    throw new Error('Start directory must resolve inside the selected workspace.')
  }
  if ((await provider.stat(cwd)).type !== 'directory') {
    throw new Error(`Start directory is not a folder: ${relative}`)
  }
  return cwd
}
