## What does this pull request do?

Fix a geometry-only loss over retained face boxes producing NaN gradients from rejected zero-score candidates.

`FaceDetector` computes `sqrt(class_score * iou_score.clamp(0, 1))` before filtering. YuNet's IoU head can predict nonpositive values. Their scores become zero and are normally rejected, but backward still evaluates the root's infinite derivative there. The zero upstream gradient from selection becomes NaN and can propagate through the shared network into every input pixel, even when the loss reads only the returned box coordinates.

Guard only zero products before the square root, then restore their exact zero scores. All forward scores and selection behavior remain the same, and positive scores retain their derivatives. This does not detach the scores or differentiate the thresholding/NMS decisions.

## Related issue or discussion

No linked issue. This is a focused correction to the retained continuous-output gradient path described in the differentiability guide. All-state FaceDetector/YuNet gradient, backward, score and NaN searches, the author's history and the complete 25-commit `face_detection.py` path history found no equivalent fix. The related #6042 BGR/input changes, #6751 test cleanup and #6688 contract documentation leave this score computation unchanged.

## What did you check?

On exact main `a41344411c4039d9dd621aff70365b16183ca868`, the new tests have **10 failures and 4 passing controls**. With the fix, **all 14 pass**:

- A real 235-anchor postprocess call in float16, bfloat16, float32 and float64 includes one retained detection and an entirely rejected second image. Negative/zero IoU candidates reproduce the failure; positive but subthreshold candidates are the passing control. Expected box coordinates and positive-score derivatives are independently specified analytically: score 0.5, logits derivatives (-0.125, 0.125), IoU derivative 0.5 and location-centre derivatives (2, 2). Rejected entries have zero gradients.
- The actual YuNet and public `FaceDetector.forward` in float32/float64 reproduce all-NaN image gradients for a loss over only the retained boxes. The reference detaches only scores used for discrete selection and keeps the same live geometry path: returned detections are exactly equal, and its finite, nonzero image gradient matches the fix.
- Complete `tests/contrib/test_face_detection.py`, all four dtypes, including slow/JIT and existing model ONNX tests: **72 passed, 2 deselected**. This offline run substitutes local randomly initialized YuNet weights for the download only; it exercises the actual model, decoding and NMS, without claiming pretrained accuracy validation.
- All 12 all-file pre-commit hooks, full `ty check kornia` and `git diff --check` pass.

Whole public-call cost on CPU, PyTorch 2.5.1, float32, one thread, local random YuNet weights, five interleaved groups of three warmed calls:

| Input / threshold | Work | Main median | Fixed median |
| --- | --- | ---: | ---: |
| 1 x 3 x 64 x 64 / 0.0 | Full forward, no grad | 9.151 ms | 8.170 ms |
| 1 x 3 x 64 x 64 / 0.0 | Full forward + box loss + image backward | 14.858 ms | 14.295 ms |
| 1 x 3 x 320 x 320 / default 0.3 | Full forward, no grad | 199.623 ms | 165.980 ms |
| 1 x 3 x 320 x 320 / default 0.3 | Full forward + box loss + image backward | 254.426 ms | 253.455 ms |

The two inputs retain 92 and 750 detections, respectively, with bitwise-identical forward outputs on main and the fix. Main has 12,288 and 307,200 NaN image-gradient entries; the fix has none. Timing varies substantially, so no speedup is claimed. The guard adds a mask and temporary score tensors proportional to the anchor count. CUDA, MPS, full Inductor and postprocessor ONNX execution were not run locally.

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated autograd behavior through face-detection scoring, designed and implemented the proposed change and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the proposed patch and its reported validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->

<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Fixed non-finite gradients during face detection when candidate detections are rejected. Selected detections continue to produce finite gradients for box coordinates, confidence scores, and IoU.

<!-- end of auto-generated comment: release notes by coderabbit.ai -->