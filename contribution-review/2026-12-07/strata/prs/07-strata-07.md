## Problem and result

The background downloader did not pass the scan's pinned size and hash to setup.download. A mirror serving the wrong length or same-size wrong content was treated as a successful transfer; the later check failed outside the fallback loop, so another available mirror was never tried.

## Related discussion

None for this focused regression fix. Open and closed pull requests were searched for the same failure; the search record and distinctions are included in the accompanying manifest.

## Approach

Pass the existing size/hash pair through setup.download's expect argument. Its existing size gate, integrity check, bad-file cleanup, and the child's existing source fallback now apply together.

## Validation

Environment: Linux; Python 3.12.16; pytest 9.2; a shallow sparse checkout of 209be8e612f987e3f1ccb76f74e2dd16368106eb. No GPU or model weights.
Tested source snapshot: a4fbacfb38641e58f51f46aa4a7fdc2b8fb770d5, except any earlier check explicitly labelled below.

The base regression was observed before the production fix: A real downloader subprocess fetched the first wrong-size HTTP source and stopped with a size mismatch on the base. It never reached the good source.

**Passed:**

- `python -m pytest terminal/tests/terminal/test_download_service.py::RealChild -q --disable-warnings --tb=short` — 3 passed. The new three-source HTTP regression rejects the wrong-size source before GET, downloads and rejects the wrong-hash source, then accepts the verified source and removes the .bad copy.
- `git diff --check` — clean.

**Failed:**

- None observed in the final focused checks listed above.

**Not run:**

- The full python tools/check step set and Windows/macOS execution were not run. The execution environment disconnected before the broader gate could be run. The affected native backends were not changed, and native/GPU performance was not measured.

## Limits

The test uses small local HTTP payloads and the real setup downloader in a child process. It does not benchmark model-sized transfers.
