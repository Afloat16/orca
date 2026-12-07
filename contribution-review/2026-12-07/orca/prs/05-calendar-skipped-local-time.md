## ELI5

When daylight-saving time skips an hour, a time inside that missing hour should produce an error. Orca should not silently create an appointment at a different hour.

## What Changed

Before, 2026-03-08T02:30 in America/New_York resolved to 01:30 local, while 2026-03-29T02:30 in Europe/Berlin resolved to 03:30. Neither requested 02:30 exists on that date.

After resolving an offsetless wall-clock input, timeInstant converts the instant back to the zone's wall time and requires it to equal the requested value. A gap returns null, so event and window validation use existing errors. Explicit offsets, ordinary local times, date-only window bounds and the existing 24:00 normalization remain supported.

## Why

The two-step offset calculation can pick either side of a time-zone gap. Checking the resulting wall clock prevents event create/update and list/suggest-time windows from quietly acting at an unintended time. Rejecting impossible user-specified times avoids guessing a different appointment hour.

## Linked Issue

Fixes #ISSUE_NUMBER

## Visual Proof

N/A. This is backend parsing, serialization or lifecycle behavior with no component or layout change. The before/after reproduction and focused regression document the observed behavior.

## Testing

- [x] I manually tested these changes locally
- [x] Automated tests added/updated, or explained why not below
- [x] Every added test fails without this change and avoids the test anti-patterns

The new regression failed against original source and passed after the change under pinned Vitest 5.1.0. Existing calendar-window-offset tests pass too (3 tests across 2 files). An additional production parseEventTime check produces the existing GoogleToolError for the gap and still accepts 24:00 as 2026-03-09T04:00:00.000Z in New York. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Performance

One additional Intl zone-offset lookup per explicit local-time parse. This is command-input work; no new polling, rendering work, request or persistent state.

## Risk

**Level:** Low. Previously accepted nonexistent wall times now produce a validation error. Date-only boundaries preserve their existing skipped-midnight handling. A plain revert restores the old conversion; existing Calendar events are not rewritten.

## AI Disclosure

Contribution owner: @Afloat16. GPT-6 Astra Pro assisted with implementation and regression analysis. Afloat16 owns the contribution's scope, review and submission.

## Review

Reviewed both directions of the old offset guess, valid neighboring times, date-only bounds and 24:00. This does not alter fractional-second support or choose a new policy for repeated fall-back hours. The change stays in the existing Google integration boundary, adds no permissions or network destinations, and changes no platform paths, SSH/mobile protocols, agent runtime contracts or UI components. Only the Linux verification described above was executed.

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