## Problem and result

A partial write truncated state.json, the only persisted host settings file, causing later startup to fall back to defaults.

Write a uniquely named sibling temporary file and replace state.json only after the write succeeds; clean up the temporary file on failure. Apply the same path to model-library changes.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/pull/7470 — Full patch checked: atomic writes apply to its new app-settings.json contract; original store.mjs direct state.json writes remain unchanged.
- https://github.com/Niko1221/Strata/issues/5601 — Different Python runtime profile-state file.

## Approach

Write a uniquely named sibling temporary file and replace state.json only after the write succeeds; clean up the temporary file on failure. Apply the same path to model-library changes.

Low: atomic replacement preserves the prior readable file under write/rename failures. Tests inject ENOSPC after writing real partial bytes and EACCES on rename. Power-loss/fsync durability is not claimed.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: 82a219e31dc587935983fad36abd6001b3d24566. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/store-atomic.test.mjs app/host/tests/models-directory-fallback.test.mjs app/host/tests/model-folder.test.mjs` — 13 passed, 2 Windows-only skips
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: 4 failed (partial-write and rename fault injection for update and model-folder switch)
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: atomic replacement preserves the prior readable file under write/rename failures. Tests inject ENOSPC after writing real partial bytes and EACCES on rename. Power-loss/fsync durability is not claimed.

Novelty searches included `"state.json" "atomic"`, `"state.json" "corrupt"`, `"could not persist state"`, `"state.json" "ENOSPC"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
