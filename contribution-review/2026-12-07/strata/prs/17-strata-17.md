## Problem and result

A stream added while a reconnect timer was pending was opened by both openStream and the reconnect sweep on the same WebSocket.

Remember the socket on which each logical stream was opened, suppressing only repeated opens on that socket while allowing future reconnects.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/pull/6070 — Background wake delivery; full patch does not modify gateway-client.
- https://github.com/Niko1221/Strata/pull/5179 — Same-turn steering and receipt handling, not duplicated mux opens.

## Approach

Remember the socket on which each logical stream was opened, suppressing only repeated opens on that socket while allowing future reconnects.

Low: affects subscription admission only. Test uses production GatewayClient with a controlled WebSocket transport; it does not establish real-Harness/network stress coverage.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: ceaa9762ec853e069974f9805c790042db1788db. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/gateway-reconnect.test.mjs app/host/tests/agent-route-race.test.mjs` — New regression passed with [s1,s2]; 10 existing bridge race tests also passed in the combined run.
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: New regression failed with outgoing stream IDs [s1,s2,s2].
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: affects subscription admission only. Test uses production GatewayClient with a controlled WebSocket transport; it does not establish real-Harness/network stress coverage.

Novelty searches included `"gateway" "duplicate"`, `"sendOpen"`, `"gateway" "reconnect"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
