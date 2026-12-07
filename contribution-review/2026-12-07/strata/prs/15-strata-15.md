## Problem and result

Stopping sharing while listen was pending could strand start's Promise and leave an untracked TCP listener running.

Serialize start/stop transitions, allowing later actions to proceed after a refused bind.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/issues/8065 — Remembering the switch across restarts, not overlapping transitions.
- https://github.com/Niko1221/Strata/pull/4582 — Startup LAN option.
- https://github.com/Niko1221/Strata/pull/5925 — Responses routing 404, not lifecycle.

## Approach

Serialize start/stop transitions, allowing later actions to proceed after a refused bind.

Low: lifecycle ordering changes; repeated starts become idempotent after the pending transition. Real loopback tests verify successful requests and rebind the same port after stop.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: 958125652669ac94f179e71c3fd619a64ab99121. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/share-lifecycle.test.mjs app/host/tests/tasks-and-sharing.test.mjs app/host/tests/cors-share.test.mjs app/host/tests/keyless-share.test.mjs` — 11 passed; separately local-share-responses.test.mjs fails 400 != 200 on both base and candidate.
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: 1 failed, 1 passed
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.
- The additional local-share-responses.test.mjs check fails with 400 != 200 on both the unmodified base and this candidate.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: lifecycle ordering changes; repeated starts become idempotent after the pending transition. Real loopback tests verify successful requests and rebind the same port after stop.

Novelty searches included `"createLocalShare"`, `"Sharing is already starting"`, `"sharing" "stop" in:title`, `"listener" "race" in:title,body` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
