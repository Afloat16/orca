## What does this pull request do?

Fixes class-ID wraparound and rounding in `mean_average_precision`.

The function compares Python class numbers with labels in their storage dtype. With `uint8` labels, `n_classes=256` rejects valid labels such as 1; with `n_classes=257`, a background-only image scores mAP 1 because class 256 wraps to background 0. A three-box example with matched background, matched class 1 and missed class 2 scores 0.6 instead of 0.5 when `n_classes=300`.

Normalize each image's labels to int64 before concatenation and use those indices for range checks and matching. This also prevents a mixed list of int64 and bfloat16 labels from rounding class 257 to 256 during concatenation, and prevents Python class numbers from rounding to neighbouring whole-number floating labels. Validation still reads the original floating values to reject negative fractions, non-finite values and non-integers. Input labels are unchanged; the existing box-derived AP dtype and matching rules are retained.

## Related issue or discussion

No existing issue for this class-ID defect was found. The complete 21-commit file history and all-state PR/issue searches were checked. This is separate from #5638's fractional-label rejection, #5593's absent-class averaging, #5556's integer-box handling, #6803's detection-count precision and #6845's per-image ground-truth lookup; their complete patches retain the original class-label comparisons.

## What did you check?

- Initial direct-main regression run: 48 failures, 40 passes, including invalid-label controls. With the final mixed-image cases added, the exact public function loaded from upstream `a41344411c4039d9dd621aff70365b16183ca868` gives 54 failures and 40 passes. Its helpers are unchanged and no matching or IoU operation is mocked.
- Complete `tests/metrics/test_map.py` on CPU with float32, float64, float16 and bfloat16 boxes: **389 passed**. Tests cover valid multi-class detections with narrow integer and whole-number half labels on either side, background-only inputs, a two-image mixed-dtype case with independently specified APs 0 and 1, unchanged caller labels, and negative/fractional/non-finite rejection.
- All twelve all-file pre-commit hooks, `ty==0.0.9 check kornia` and `git diff --check` passed.
- A separate comparison confirms the original error categories and messages for -0.5, 2.5 and 3.5 at `n_classes=3`, NaN, infinity and unsupported complex labels.

Local environment: Python 3.12.16, PyTorch 2.5.1+cpu. CUDA, MPS, full Inductor and ONNX conformance were not run locally.

### Complete-call cost

One CPU thread, float32 boxes, gradients enabled and autocast off. Each call evaluates eight images with 16 objects and 32 detections per image, four observed foreground classes. Inputs are built outside the timing. Five interleaved groups of five warmed complete calls compare the exact upstream function, this change and the upstream function with each input label tensor converted externally to int64 inside the timed wrapper. Values below are the median of the five group medians.

| Label dtype | Classes | Main | This change | External int64 conversion |
| --- | ---: | ---: | ---: | ---: |
| int64 | 81 | 30.215 ms | 30.087 ms | 30.023 ms |
| uint8 | 81 | 30.300 ms | 30.015 ms | 30.234 ms |
| uint8 | 300 | 65.089 ms | 33.070 ms | 33.437 ms |

The 300-class main result incorrectly contains four extra classes, 257–260, so its timing is not an equivalent-output performance comparison. The fixed result exactly matches the external conversion in all three workloads. The 81-class timing ranges overlap; no speedup is claimed. Narrow and floating labels require int64 copies; an existing int64 label tensor is reused before the existing concatenation. The 384 concatenated labels occupy 3,072 bytes rather than 384 bytes for uint8, excluding conversion temporaries and other allocations.

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated label comparisons in mean average precision, designed and implemented the proposed change and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the proposed patch and its reported validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->
<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Improved mean average precision label handling to preserve class identities across integer and floating-point label types, including large class IDs.
  * Invalid floating-point labels such as NaN, infinity, negative values, and fractional values are now checked.
  * Background-only inputs remain unscored.
<!-- end of auto-generated comment: release notes by coderabbit.ai -->