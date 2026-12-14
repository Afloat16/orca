import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  normalizeWorkspaceStartDir,
  requireWorkspaceStartDir,
  WORKSPACE_START_DIR_ERROR
} from '../../agent-launch/contracts/workspace-start-dir'

export const WorkspaceStartDir = lazyZodSchema(() =>
  z
    .string()
    .refine((value) => normalizeWorkspaceStartDir(value) !== null, WORKSPACE_START_DIR_ERROR)
    .transform(requireWorkspaceStartDir)
)
