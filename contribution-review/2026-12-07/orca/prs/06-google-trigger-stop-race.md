## ELI5

Stopping Google's automation checker should prevent new runs even when a Gmail request is already in progress. Mail that was not handed over should remain available after restart.

## What Changed

Before, stop() prevented future ticks and cleared timers, but a tick awaiting Gmail metadata continued into fire() after the response arrived. It could start a new automation and advance the history cursor during shutdown.

After, fire() returns false when stopped. This suppresses the late handoff and uses the existing failed-handoff path to retain the Gmail cursor. A fresh checker can read and deliver the pending message normally. The regression stops during a controlled read, verifies no event and cursor `before`, then restarts and verifies the exact message and cursor `after`.

## Why

The public stop boundary must cover work already awaiting a response. Returning false matters: treating cancellation as successful would advance the cursor and lose undelivered mail. The existing retry/deduplication path already handles unfinished handoffs.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend parsing, serialization or lifecycle behavior with no component or layout change. The before/after reproduction and focused regression document the observed behavior.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

Pinned Vitest 5.1.0 passed the new deterministic concurrency/data-integrity regression and existing checker suite (2 files, 10 tests). Against original production code, the new regression failed because the stopped checker delivered the pending event. The test uses a deferred promise at the GoogleApi boundary and asserts events plus cursor state, with no sleeps or timer guesses. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Performance

One boolean check before an event handoff. No new request, polling, timer, map or disk operation.

## Risk

**Level:** Low. An unhanded event completing after stop is retried later rather than dispatched during shutdown. Already-started runs are not canceled. Existing event-key deduplication handles replayed batches. A plain revert restores old lifecycle behavior.

## AI Disclosure

Contribution owner: @Afloat16. GPT-6 Astra Pro assisted with implementation and regression analysis. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed the stop/read interleaving, false-versus-true cursor semantics, existing timer cancellation and delivery by a fresh checker after restart. The change stays in the existing Google integration boundary, adds no permissions or network destinations, and changes no platform paths, SSH/mobile protocols, agent runtime contracts or UI components. Only the Linux verification described above was executed.

## Agent skill upstream boundary

- [x] Not applicable, or this change copies or mechanically translates no upstream skill-installer source, tests, fixtures, registry entries, path tables, comments, or documentation.

## Notes

No saved-data migration or platform-specific paths.

## Checklist

- [x] This PR is small and focused
- [x] I explained what changed and why, including before/after and mechanism
- [x] I stated the risk and revert behavior
- [x] Visual proof is N/A with a reason
- [x] Self-reviewed for correctness and performance
- [x] Cross-platform, SSH/remote and agent/integration impact considered
- [ ] Full pnpm lint, typecheck, test and build; CI coverage remains needed