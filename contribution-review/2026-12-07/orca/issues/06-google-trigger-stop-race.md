## Problem

Stopping Google's automation checker should prevent new runs even when a Gmail request is already in progress. Mail that was not handed over should remain available after restart.

## Reproduction

Observed against stablyai/orca commit 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

Start a GoogleTriggerChecker with an existing Gmail history cursor and a matching Gmail rule. At the GoogleApi boundary, delay the message metadata response with a deferred promise. After the lookup starts, call stop(), release the response and await tick(). Inspect delivered events and stored history. Repeat with a fresh checker using the retained state.

## Actual result

Stop a checker while its Gmail metadata lookup is blocked, then release the response. The original checker still delivers gmail:owner@example.test:mail and advances history.

## Expected result

The stopped checker delivers no event and leaves historyId='before'. A new checker delivers the pending key once and advances historyId='after'.

## Production path

src/main/google/google-trigger-checker.ts

## Verification

Pinned Vitest 5.1.0 passed the new deterministic concurrency/data-integrity regression and existing checker suite (2 files, 10 tests). Against original production code, the new regression failed because the stopped checker delivered the pending event. The test uses a deferred promise at the GoogleApi boundary and asserts events plus cursor state, with no sleeps or timer guesses. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Proposed fix

Before, stop() prevented future ticks and cleared timers, but a tick awaiting Gmail metadata continued into fire() after the response arrived. It could start a new automation and advance the history cursor during shutdown.

After, fire() returns false when stopped. This suppresses the late handoff and uses the existing failed-handoff path to retain the Gmail cursor. A fresh checker can read and deliver the pending message normally. The regression stops during a controlled read, verifies no event and cursor `before`, then restarts and verifies the exact message and cursor `after`.

## Related work checked

- #52068: Guards initial dynamic import so stop cannot start a new tick; does not cover an in-flight Gmail tick.
- #55672: Revalidates queued calendar reminder rules.
- #55707: Calendar timer revalidation implementation.
- #55534: Calendar schedule refresh/cursor recovery, not stop during mail reads.

## Environment

Linux; Node 24.22.3; deterministic local fixtures. No live Google account was modified.