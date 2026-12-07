## Problem and result

A proxy or remote server disconnecting before the final HTTP chunk caused http.client.IncompleteRead to escape the telemetry client's error boundary. Monitor and activity clients expect ClientError for a lost connection; the uncaught exception could terminate them.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Translate HTTP protocol/read exceptions into the existing redacted ClientError path, which retains exit code 3 and allows callers' existing connection recovery behavior.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: e5e626534a97b034190cec0aa2b9e33673d43c5a, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: A real local HTTP server sent one complete chunk and closed without the terminating zero chunk. The base raised uncaught IncompleteRead.

**Passed:**

- `python -m pytest terminal/tests/terminal/test_client_truncated_http.py terminal/tests/terminal/test_connections.py -q --disable-warnings --tb=short` — 9 passed; 2 subtests passed, including portable connection coverage
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

The disconnect is reproduced with a local HTTP server. Remote proxy products and native GPU execution were not exercised.
