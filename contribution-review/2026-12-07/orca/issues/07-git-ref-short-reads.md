## Problem

The worktree branch-use probe stops reading a ref file whenever a successful read returns fewer bytes than requested. A short read is not necessarily EOF. This can truncate a linked worktree's HEAD and make an occupied branch appear free.

## Reproduction

Verified on Linux with Node 24.22.3 and real Git against main 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

1. Create a temporary Git repository and a linked worktree checked out on branch feature.
2. Read the linked worktree's actual HEAD through the production branch-use probe.
3. At the FileHandle.read boundary, cap each real filesystem read at 18 bytes. The file contents and Git repository remain real.
4. Probe refs/heads/feature.

Expected: the reader reaches EOF and the existing occupied-branch fallback is selected.
Actual: the original reader retains only "ref: refs/heads/fe", and the probe reports free.

This models a permitted short-read result without fabricating ref contents. It does not claim that every local filesystem regularly returns short reads.

## Prepared fix and evidence

Continue until read returns zero or the existing 4 KiB ceiling is reached. The branch-usage test file passes 9 tests after the fix; the new regression fails with the original implementation (free instead of fallback). Formatting and lint checks pass. The full repository pnpm check is blocked by unavailable workspace dependencies.

Proposed commit: https://github.com/Afloat16/orca/commit/b99115d0bb118f29394ca9fb2da977fb09e47a99

History checked: #58260 introduced the bounded ref probe; no equivalent short-read fix was found. The change leaves file-size limits, symbolic-ref handling and the existing fallback policy intact.