## Problem and result

After a download failed, strata downloads cancel ID --discard returned success without deleting its partial files. Failed items never became cancelled, so the cleanup branch was unreachable. Users can now reclaim the partial download through the advertised command.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Allow failed items to enter the existing cancelled state. Exercise the actual CLI for keeping partial data without --discard, discarding both part and resume metadata with --discard, and preserving completed model files.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: 1e56bdb7cc9f58230a3cc8f29be5e31c7736a79a, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: The CLI regression failed on the base because the item remained failed and its partial files were left behind.

**Passed:**

- `python -m pytest terminal/tests/terminal/test_download_service.py -q --disable-warnings --tb=short` — 14 passed
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

Only incomplete files of a cancelled item are discarded. The regression uses temporary state and files.
