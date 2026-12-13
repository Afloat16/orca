import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const UpdaterCheckParams = lazyZodSchema(() =>
  z.object({
    includePrerelease: z.boolean().optional(),
    includePerfPrerelease: z.boolean().optional(),
    ignoreUpdateDelay: z.boolean().optional(),
    targetTag: z.string().trim().min(1).max(128).optional()
  })
)

export const UpdaterDownloadParams = lazyZodSchema(() =>
  z.object({
    expectedVersion: z.string().trim().min(1).max(128).optional()
  })
)

export const UpdaterInstallParams = lazyZodSchema(() =>
  UpdaterDownloadParams.extend({
    restartConsent: z
      .object({
        revision: z.string().regex(/^\d+$/).max(128),
        chatSessionIds: z.array(z.string().min(1).max(4096)).max(10000),
        terminalPtyIds: z.array(z.string().min(1).max(4096)).max(10000),
        plainSshTargetIds: z.array(z.string().min(1).max(4096)).max(10000)
      })
      .optional()
  })
)
