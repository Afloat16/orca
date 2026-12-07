## What does this pull request do?

Preserves the error region and training gradient of `HausdorffERLoss` and `HausdorffERLoss3D` for weakly misclassified probabilities near 0.5.

For example, an ordinary bfloat16 softmax of `[-0.005, 0]` produces `[0.498046875, 0.5]`. For a true-class target of 1, the current subtraction rounds `0.498046875 - 1` to exactly `-0.5`. Squaring and subtracting 0.25 then removes this erroneous pixel from the binary region before erosion. A spatially constant wrong region consequently returns zero loss and zero logit gradient. Float16 also loses part of the loss for weakly wrong softmax outputs.

Factor the same thresholded squared-error expression about 0.5 before subtracting the target. The loss formula, threshold, reductions, erosion, output dtype and options are unchanged. Both dimensions share one corrected base method.

## Related issue or discussion

This is a direct correctness fix to the existing ER formula established in #6678. That change defined the current thresholded region and depth weighting; this patch preserves that definition in finite precision. #6838 introduced a separate DT loss and did not change ER error formation. The existing ER workspace optimization in #6864 and scalar-allocation change in #6967 address different operations. No new loss or API is introduced.

## What did you check?

- New public-loss regressions start with two-class softmax logits, broadcast the probabilities over actual images and volumes, and check both loss and backward gradients to those logits. The independent reference evaluates the original squared-error formula in double using the **same already-quantized probabilities**, with the analytically known depth weight of a constant region. Covers both class orders, mean/sum reductions, three near-threshold logit differences and all four floating dtypes.
- Exact-main baseline for these final regressions: **20 failed, 28 passed**. With the fix: **48 passed**. The baseline harness loads the unchanged `perform_erosion` method from main `a41344411c4039d9dd621aff70365b16183ca868`; the public loss, softmax, erosion and autograd are real in both runs.
- Complete `tests/losses/test_hd.py`, CPU float32/float64/float16/bfloat16: **205 passed, 12 skipped, 6 deselected** on PyTorch 2.5.1.
- Additional uncommitted controls: **96 passed** across both dimensions, all four dtypes, default `k=10`, high/low/correct/tied confidence and autocast on/off, using the same double reference and logit gradients. Both public ER classes also pass actual `torch.compile(backend="aot_eager", fullgraph=True)` value/backward comparisons.
- All twelve all-file pre-commit hooks, `ty check kornia` and staged diff checks passed. CUDA, MPS, full Inductor and ONNX were not run locally.

Whole-call cost check includes softmax, the public loss with default `k=10`, and backward. CPU, one thread, autocast off, five interleaved groups of five warmed calls:

| Input | Main | Fixed |
| --- | ---: | ---: |
| 2 x 2 x 128 x 192, float32 | 4.021 ms | 4.051 ms |
| 2 x 2 x 128 x 192, float64 | 7.079 ms | 7.963 ms |
| 1 x 2 x 16 x 48 x 48, float32 | 3.560 ms | 4.095 ms |
| 1 x 2 x 16 x 48 x 48, float64 | 5.864 ms | 6.504 ms |

Normal-confidence outputs and gradients agree in these workloads. The factorization adds tensor work; these observed costs are disclosed without a speedup claim. This is one numerical-correctness improvement for the shared ER loss path.

Follow-up validation: the MPS job exposed NaN/zero values in the new double-precision test reference while the production losses were finite. The reference now moves tensors to CPU before double conversion, casts gradients on CPU before device transfer, and compares the scalar loss on CPU. All 48 CPU dtype cases still pass with unchanged tolerances; the MPS rerun is pending.

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated low-precision erosion weights in Hausdorff losses, designed and implemented the proposed change and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the proposed patch and its reported validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->
<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Improved numerical stability in 2D and 3D Hausdorff erosion losses for regions near the probability threshold. These regions and their gradients are better preserved across supported numeric precisions and mean or sum reductions, helping maintain consistent loss values and gradient calculations when predictions are close to the threshold.
<!-- end of auto-generated comment: release notes by coderabbit.ai -->