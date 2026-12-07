## Problem and result

Two writers to the same state file shared the fixed .tmp path. When their writes overlapped, one replacement consumed the other's temporary file and the other writer raised FileNotFoundError. Model scan hash caches and other shared state writers could therefore fail or expose a partially overwritten temporary file as the destination.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Allocate a unique neighboring temporary file for each write, close it before the existing platform-aware replacement, and remove it on either success or failure.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: 23fd5da97702a10d55cdce117d1892f5b95f02d2, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: A barrier synchronized two real writes immediately before replacement. The base failed with FileNotFoundError. A separate replacement-failure regression showed a leftover temporary file on the base.

**Passed:**

- `python -m pytest terminal/tests/time_skip/test_atomic.py -q --disable-warnings --tb=short` — 6 passed, including concurrent writers and failed-replace cleanup
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

Whole-file writes are isolated; concurrent read-modify-write updates still need the caller's own locking. Temporary state files use tempfile's private permissions. Windows retry behavior is covered by the existing mocked platform test, not a Windows machine.
