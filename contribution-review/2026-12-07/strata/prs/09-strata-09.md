## Problem and result

A downloader can finish after alive() succeeds but before psutil constructs or inspects the process. NoSuchProcess then escaped kill_tree and made pause/cancel fail with a traceback even though the child had already stopped.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Treat NoSuchProcess as completion of the requested stop. The CLI regression forces that specific liveness-check race for both pause and cancel and verifies that the requested queue transition is retained.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: c499746788996d12b04ff68a23797f07cae43520, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: Both pause and cancel subtests raised uncaught psutil.NoSuchProcess on the base.

**Passed:**

- `python -m pytest terminal/tests/terminal/test_download_service.py -q --disable-warnings --tb=short` — 14 passed; 2 subtests passed
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

The exact scheduling window is injected with a mock; the normal queue and child-stop tests also pass. Other process access errors retain existing behavior.
