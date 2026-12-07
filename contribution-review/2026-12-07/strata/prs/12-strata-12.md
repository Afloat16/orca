## Problem and result

Command tool stdout/stderr chunks were independently decoded, corrupting characters split between pipe reads.

Use an independent UTF-8 stream decoder on each pipe while preserving the output cap, exit handling and timeout behavior.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/pull/4588 — Benchmark, not custom command decoding.
- https://github.com/Niko1221/Strata/pull/4222 — Engine tool/grammar change, different boundary.

## Approach

Use an independent UTF-8 stream decoder on each pipe while preserving the output cap, exit handling and timeout behavior.

Low: decoding changes only. A real Node child interleaves split Chinese, accented and emoji bytes; a trailing incomplete sequence still flushes.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: 32e3d5fd1b48696d640e88b879b4bc88869efe14. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/custom-command-utf8.test.mjs app/host/tests/custom-command-tools.test.mjs` — 9 passed, 1 Windows-only skip
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: 1 failed, 1 passed
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: decoding changes only. A real Node child interleaves split Chinese, accented and emoji bytes; a trailing incomplete sequence still flushes.

Novelty searches included `"custom-command-run"`, `"custom" "UTF-8"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
