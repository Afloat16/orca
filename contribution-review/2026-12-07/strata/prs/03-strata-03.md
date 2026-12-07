## Problem and result

A newline in the configured model name split metric samples across lines, making the Prometheus exposition invalid. Model labels now encode newlines as the exposition format expects.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Add newline escaping after the existing backslash and quote escaping. Check the resulting samples with the existing parser and a hard-coded label expectation.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: e2535658e73acf6cf77973c788c9d1534b41523f, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: The new parser-based regression failed on the base at the first sample containing the unescaped newline.

**Passed:**

- `python -m pytest terminal/serve/test_prometheus.py -q --disable-warnings --tb=short` — 7 passed on the final code, including the independent expected label
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

This is an observability correctness fix for model names containing newlines. No performance claim.
