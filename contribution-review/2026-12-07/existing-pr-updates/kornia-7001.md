## What does this pull request do?

A camera with four zero distortion coefficients and the same camera represented by fourteen zero coefficients behave differently when floating-point input dtypes differ. For example, float64 pixels/intrinsics with float32 coefficients work with four coefficients, but `distort_points` raises a matrix-product dtype error with fourteen. This is the sensor-tilt branch, even when both tilt angles are zero. Converting the coefficients to float64 before calling the function is the existing workaround.

Use the polynomial result's promoted dtype when constructing the forward tilt matrix. In `undistort_points`, promote the normalized coordinates and tilt parameters together before `transform_points`; otherwise that helper can round wider coordinates to the matrix dtype, or round a wider matrix's result back to the points' dtype. Both changes keep the same camera representation consistent across the coefficient layouts.

The regressions cover float64 points, intrinsics, coefficients and `new_K` paired with float32 inputs; zero-padding through the 4/5/8/12/14-coefficient layouts; nonzero tilt in both directions; and mixed-dtype point/coefficient gradients. Nonzero expected pixels are hardcoded from the independent OpenCV `Pz @ R` construction, with the generation snippet in the test.

## Related issue or discussion

No matching open issue or prior fix found after searching mixed-dtype distortion, sensor tilt and calibration histories. This follows the existing dtype handling in #6738 and the sensor-tilt autocast guard in #6822; neither addressed this mismatch. No public API or model mode is added.

## What did you check?

The final 14 regressions on main `a41344411c4039d9dd621aff70365b16183ca868` produced **9 failures and 5 passes**. The failing-before run used a separate main worktree and verified `kornia.__file__` and the interpreter path.

After the fix, both full calibration test files report **167 passed, 2 xpassed, 6 deselected**. The existing suite includes zero/nonzero tilt, batching, TorchScript, autocast, gradients, image undistortion and compile tests. All 12 repository pre-commit hooks and the pinned type checker also pass.

Environment: Python 3.12.16, PyTorch 2.5.1+cpu, CPU float32/float64. Pixi is unavailable, so its underlying commands were run directly. Existing compile tests used AOT eager. CUDA/MPS, the full repository suite, and the full Inductor/ONNX conformance selections were not run locally.

```text
OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 KORNIA_TEST_OPTIMIZER=aot_eager \
  .venv/bin/python -m pytest tests/geometry/calibration/test_distort.py \
  tests/geometry/calibration/test_undistort.py --device=cpu --dtype=float32,float64 -q --tb=short
# 167 passed, 2 xpassed, 6 deselected

.venv/bin/python -m pre_commit run --all-files
# All 12 hooks passed

uvx --from ty==0.0.9 ty check kornia
# All checks passed!

git diff --cached --check
# Passed
```

## Which part was done by a human, if any?

Primary contribution owner: @Afloat16. Afloat16 defined the practical-impact and novelty criteria, directed the contribution, and confirmed reviewing the submitted changes. Afloat16 is responsible for the submission and maintainer follow-up.

ChatGPT (GPT-6 Astra Pro) investigated the sensor-tilt dtype mismatch, designed and implemented the fix and regression tests, and ran the automated checks reported above. A separate ChatGPT agent reviewed the patch, dtype behavior, reference tests, and validation evidence.

Posted on behalf of @Afloat16 by ChatGPT (GPT-6 Astra Pro).


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->

<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **Bug Fixes**
  * Distortion and undistortion now handle mixed float32 and float64 inputs consistently when sensor tilt is applied, returning results in the promoted dtype while preserving precision.

<!-- end of auto-generated comment: release notes by coderabbit.ai -->