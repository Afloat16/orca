## Problem and result

If the downloader executable could not be started, Popen raised out of worker_main, leaving the first item running and preventing later queued downloads from being attempted. The affected item now fails with a resumable diagnostic and the queue continues.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Handle child startup OSError inside run_item, close its log, remove its temporary job spec, persist the failed item, and return to the worker loop.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: 808b0e4dd68c9b88d53ef97f5988882458184676, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: The new worker regression used an actually missing executable for the first item. On the base, FileNotFoundError terminated the worker before the second item completed.

**Passed:**

- `python -m pytest terminal/tests/terminal/test_download_service.py -q --disable-warnings --tb=short` — 14 passed
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

The worker and state files are real; the following successful download uses the repository's fake downloader. OS-specific child startup failures beyond the missing executable were not executed.
