## Problem and result

Completed model API replies remained pending until HTTP EOF even after [DONE], message_stop or response.completed, eventually reporting a timeout if the provider kept the response open.

Stop reading at the protocol terminal event and cancel the owned reader. Continue past Chat Completions finish_reason so its later usage event is retained.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/issues/4690 — Opposite direction: native gateway server mislabeled client close after [DONE] as cancellation. This change is the saved-provider client waiting for EOF.
- https://github.com/Niko1221/Strata/pull/7459 — Troubleshooting documentation only.
- https://github.com/Niko1221/Strata/pull/4502 — Reasoning token reporting, not stream completion.

## Approach

Stop reading at the protocol terminal event and cancel the owned reader. Continue past Chat Completions finish_reason so its later usage event is retained.

Low: protocol terminal events now end the request before transport EOF. Incomplete replies and explicit cancellation retain their existing error behavior; tests check final usage and socket release.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: f542ae0716265679231cb7ef1acf2bfaee4ec8cc. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/model-provider-completion.test.mjs app/host/tests/model-providers.test.mjs app/host/tests/model-providers-history-images.test.mjs` — 22 passed
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: All 3 protocol regressions timed out against a real loopback server that kept the completed HTTP response open.
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: protocol terminal events now end the request before transport EOF. Incomplete replies and explicit cancellation retain their existing error behavior; tests check final usage and socket release.

Novelty searches included `"model-providers" "[DONE]"`, `"message_stop" "connection"`, `"SSE" "completed"`, `"API" "stream" "never closes"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
