## Problem

When daylight-saving time skips an hour, a time inside that missing hour should produce an error. Orca should not silently create an appointment at a different hour.

## Reproduction

Observed against stablyai/orca commit 3811ac532ccf5cdd93ce527b9b19c6a3b629de3f.

Call timeInstant and parseEventTime for New York 2026-03-08T02:30 and Berlin 2026-03-29T02:30. Compare the resolved instant's local clock to the original input. Also check the valid New York times 01:30 and 03:30 and its date-only midnight bound.

## Actual result

parseEventTime('2026-03-08T02:30','America/New_York','--start') resolves to 2026-03-08T06:30:00.000Z, or 01:30 local. The Berlin gap resolves to 03:30 local.

## Expected result

Both gap inputs return null through timeInstant. parseEventTime raises GoogleToolError; neighboring valid times retain fixed expected UTC values.

## Production path

src/main/google/google-time-zone.ts

## Verification

The new regression failed against original source and passed after the change under pinned Vitest 5.1.0. Existing calendar-window-offset tests pass too (3 tests across 2 files). An additional production parseEventTime check produces the existing GoogleToolError for the gap and still accepts 24:00 as 2026-03-09T04:00:00.000Z in New York. oxfmt and oxlint pass.

Executed on Linux with Node 24.22.3. The repository pnpm test wrapper could not complete because the available sparse checkout lacks the @orca/process-host workspace package. Full repository lint, typecheck and build were not run. Isolated results above must not be presented as full repository gate results.

## Proposed fix

Before, 2026-03-08T02:30 in America/New_York resolved to 01:30 local, while 2026-03-29T02:30 in Europe/Berlin resolved to 03:30. Neither requested 02:30 exists on that date.

After resolving an offsetless wall-clock input, timeInstant converts the instant back to the zone's wall time and requires it to equal the requested value. A gap returns null, so event and window validation use existing errors. Explicit offsets, ordinary local times, date-only window bounds and the existing 24:00 normalization remain supported.

## Related work checked

- #46552: Offset at local midnight for date-only windows; does not validate explicit gap clocks.
- #51166: Impossible calendar dates and clocks like 25:00; explicitly preserves 24:00.
- #55441: Select calendar zone for offsetless bounds.
- #50388: Local seconds and exact moved-event duration (full body/patch checked). No DST-gap round-trip validation.

## Environment

Linux; Node 24.22.3; deterministic local fixtures. No live Google account was modified.