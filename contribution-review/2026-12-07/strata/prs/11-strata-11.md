## Problem and result

Valid attachment bytes containing the boundary token away from a complete delimiter line were silently truncated. A MIME epilogue could also be registered as an extra attachment.

Recognize complete CRLF-delimited boundary lines, including optional transport padding, and stop at the closing delimiter.

## Related discussion

None required for this focused bug fix. Relevant earlier work checked:

- https://github.com/Niko1221/Strata/pull/7885 — Ling multipart model download progress, different protocol.
- https://github.com/Niko1221/Strata/pull/1119 — Document attachments feature, not delimiter framing.

## Approach

Recognize complete CRLF-delimited boundary lines, including optional transport padding, and stop at the closing delimiter.

Low: changes the multipart framing parser. Browser-generated random boundaries rarely collide; the regression uses valid multipart payloads through createUploads.accept and verifies saved files byte for byte.

## Validation

Base: 209be8e612f987e3f1ccb76f74e2dd16368106eb. Tested candidate: 781351548226fadb9933d6a5eefcd0c0b23c09dc. Linux, Node.js 24.22.3.

**Passed:**

- `node --test app/host/tests/multipart-delimiters.test.mjs app/host/tests/chat-uploads.test.mjs` — 8 passed
- `git diff --check` — clean.
- An aggregate candidate containing the eight independently prepared host changes applied without conflicts and passed 89 related tests, with 3 existing Windows-only skips.

**Failed:**

- Base negative control: 5 failing regressions, 1 passing control
- Aggregate typecheck and Vite build attempts were killed by the execution environment with exit 137; one retry with a 512 MB Node heap was also killed. No successful aggregate build is claimed.

**Not run:**

- Full `python tools/check`, the full host suite, desktop UI, Windows/macOS, and model/GPU execution. The execution environment disconnected before broader validation could complete.

## Limits

Low: changes the multipart framing parser. Browser-generated random boundaries rarely collide; the regression uses valid multipart payloads through createUploads.accept and verifies saved files byte for byte.

Novelty searches included `"multipart"`, `"chat-uploads"`, `"attachments" "boundary"` across open and closed upstream PRs/issues; no equivalent submitted fix was found in those searches.
