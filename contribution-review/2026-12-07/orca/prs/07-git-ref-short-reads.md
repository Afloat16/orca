## ELI5

A branch already checked out in another worktree must remain protected. Reading only the first part of that worktree's HEAD can incorrectly make the branch look unused.

## What Changed

The bounded worktree ref reader now continues after a short successful read. It stops at a zero-byte read or the existing 4 KiB ceiling. Previously it treated any read shorter than the requested chunk as EOF.

A regression creates a real Git repository and linked worktree on feature, caps actual FileHandle reads at 18 bytes, then checks the production branch-use probe. The original code reads only "ref: refs/heads/fe" and returns free. The fix reads the whole ref and selects the existing fallback for the occupied branch.

## Why

A short filesystem read is not an EOF guarantee. The reader already has the necessary loop and capacity bound, so removing the early exit preserves the existing architecture and protections.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend ref-file reading with no UI or interaction change.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

Linux, Node 24.22.3, real Git: git-worktree-branch-usage.test.ts passes all 9 tests under pinned Vitest 5.1.0 in an isolated Node configuration. Restoring the original production reader makes the new case fail (free instead of fallback); the other 8 cases were skipped in that targeted negative run. oxfmt 0.79.0 and oxlint 1.94.0 pass for both changed files. A separate production-module probe reproduced the same before/after.

The official pnpm check:changed command was attempted with verify-deps-before-run=error and is blocked by missing workspace dependencies. Full repository checks remain for CI. Native Windows/macOS and remote filesystem behavior were not exercised.

## Performance

A normal short ref usually needs one extra zero-byte read to confirm EOF. The 4 KiB ceiling is unchanged. No new subprocesses, polling or caches.

## Risk

**Level:** Low. This only changes when the bounded read finishes. A plain revert restores the old behavior; no stored files or settings are migrated.

## AI Disclosure

GPT-6 Astra Pro assisted with implementation and verification. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed actual short-read behavior, the capacity boundary, symbolic-ref fallback and file-handle cleanup. The same Node filesystem API serves all supported platforms; no platform-specific paths or SSH/mobile protocol changes. No new input authority or write capability is introduced.

## Agent skill upstream boundary

- [x] Not applicable, or this change copies or mechanically translates no upstream skill-installer source, tests, fixtures, registry entries, path tables, comments, or documentation.

## Notes

Related history: #58260 introduced the probe; this fixes its read completion condition.

## Checklist

- [x] This PR is small and focused
- [x] I explained what changed and why
- [x] I stated the risk and revert path
- [x] N/A with reason for visual proof
- [x] Self-reviewed for correctness, security, and performance
- [x] Cross-platform and remote impact considered
- [ ] Full pnpm lint, typecheck, test and build pass; CI coverage is still needed
