## Problem and result

A local server or SSH tunnel bound to 127.0.0.2 was treated as remote: the monitor refused plain HTTP, and Control sent requests through the system proxy. This broke a legitimate way to run multiple local endpoints.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Recognize numeric loopback addresses with ipaddress.is_loopback in the monitor and shared Control opener. Existing hostname/local-address handling continues to handle its own cases.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: 8427288e2550114318018e7e4f1ffd4f94690751, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: Against a real HTTP server on 127.0.0.2 with an unreachable HTTP proxy configured, the base monitor raised the remote-HTTPS requirement and the Control opener failed through the proxy.

**Passed:**

- `python -m pytest terminal/tests/terminal/test_loopback.py terminal/tests/terminal/test_connections.py -q --disable-warnings --tb=short` — 12 passed; 4 subtests passed, including real loopback HTTP requests with the dead proxy and portable connection coverage
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

Executed on Linux. The extra-address integration test reports a skip on environments that cannot bind a secondary loopback address; it did not skip here. Native OS proxy settings on Windows/macOS were not exercised.
