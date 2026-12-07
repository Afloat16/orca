## Problem and result

Companion-file refresh copied the new layout before deleting obsolete owned files, failing with EEXIST/EISDIR on file-to-directory or directory-to-file upgrades.

Remove obsolete manifest-owned files first and prune empty parents only, then copy the current skill assets. Untracked files preserve their directories.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/issues/6245 — Initial missing companion-file copying, not subsequent layout changes.
- https://github.com/Niko1221/Strata/issues/6857 — Whole user skill removal during upgrades, not tracked asset layout refresh.
- https://github.com/Niko1221/Strata/pull/8495 — Unicode-only skill folder slug, different failure.

## Approach

Remove obsolete manifest-owned files first and prune empty parents only, then copy the current skill assets. Untracked files preserve their directories.

Medium: file cleanup ordering changes. Cleanup still removes only previously tracked files; non-empty folders with personal files are kept and replacement is refused.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: 01b8238136c6eadd44e374f7237600df7e3d9a7d. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/skill-extra-layout.test.mjs app/host/tests/skill-extras.test.mjs app/host/tests/skill-live-6857.test.mjs app/host/tests/skill-delete.test.mjs` — 13 passed
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: 2 failed, 1 preservation control passed
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Medium: file cleanup ordering changes. Cleanup still removes only previously tracked files; non-empty folders with personal files are kept and replacement is refused.

Novelty searches included `"copySkillExtras"`, `"skill" "directory" "file"`, `"skill" "ENOTDIR"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
