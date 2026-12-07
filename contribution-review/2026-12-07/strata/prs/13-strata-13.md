## Problem and result

Archive retention sorted by skill name before time, so deleting alpha could immediately erase its recovery copy while retaining an older zulu backup.

Sort existing archive timestamps chronologically, with legacy mtime fallback and a same-second tie preference for the newly archived folder.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/issues/7209 — Original skill deletion feature, not retention ordering.
- https://github.com/Niko1221/Strata/issues/8466 — Windows external-skill import crash, not retention.

## Approach

Sort existing archive timestamps chronologically, with legacy mtime fallback and a same-second tie preference for the newly archived folder.

Low: count and byte quotas remain the same; only eviction ordering changes. Tests deliberately give source and backup misleading mtimes and verify recoverable bytes.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: 78974a3b5fa60645efd18550c7a82b882fb755e6. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/skill-archive-retention.test.mjs app/host/tests/skill-delete.test.mjs app/host/tests/skill-extras.test.mjs app/host/tests/skill-live-6857.test.mjs` — 12 passed
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: 2 failed
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: count and byte quotas remain the same; only eviction ordering changes. Tests deliberately give source and backup misleading mtimes and verify recoverable bytes.

Novelty searches included `"archiveSkillFolder"`, `"skills-removed"`, `"skill" "oldest"`, `"archive" "skill"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
