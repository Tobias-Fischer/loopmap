# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Summary of tests in this file:

- Continuations preserve the stop index and reject incompatible state.
- Options are consistent across entry points and don't change TF32 flags.
- Image loading records orientation and exact resize transforms.
- The geometry decoder rejects invalid depth and emits explicit FP32.
"""

from pathlib import Path

import numpy as np
import pytest
import torch
from PIL import Image

from loopmap import AdaptiveStoppingConfig, LoopMapper, load_image_sequence
from loopmap.inference import decode_cameras_and_points, inference_size_hw
from tests.conftest import make_tiny_model


def test_continuation_contract() -> None:
    mapper = LoopMapper(make_tiny_model(), "cpu")
    other = LoopMapper(make_tiny_model(seed=2), "cpu")
    x = torch.rand(2, 3, 32, 48)
    first = mapper.loop(
        x, max_steps=2, adaptive_stopping={"cutoff": 1e9}, return_state=True
    )
    assert first.state is not None and first.stop_step == 2 and first.stopped
    with pytest.raises(ValueError, match="different LoopMapper"):
        other.continue_loop(first.state, additional_steps=2)
    assert first.state.steps_done == 2
    continuation = mapper.continue_loop(first.state, additional_steps=2)
    assert continuation.stop_step == 2
    assert continuation.primary is None and continuation.stop_result is None
    assert continuation.latest.refinement_steps == 4
    assert list(continuation.reconstructions) == [4]
    assert first.state.steps_done == 4 and first.executed_steps == 2


def test_step_validation_and_fixed_inference() -> None:
    mapper = LoopMapper(make_tiny_model(), "cpu")
    x = torch.rand(2, 3, 32, 48)
    for keep in [False, True]:
        with pytest.raises(ValueError, match="max_steps.*integer"):
            mapper.loop(x, max_steps=1.5, return_state=keep)
        with pytest.raises(ValueError, match="decode_steps.*integer"):
            mapper.loop(x, decode_steps=[1.5], return_state=keep)
        with pytest.raises(ValueError, match="nonempty"):
            mapper.loop(x[:0], return_state=keep)
    for kwargs in [
        {"criterion": "invalid"},
        {"cutoff": float("nan")},
        {"patience": True},
    ]:
        with pytest.raises(ValueError):
            AdaptiveStoppingConfig(**kwargs)
        with pytest.raises(ValueError):
            AdaptiveStoppingConfig.from_mapping(kwargs)
    prev_matmul_tf32 = torch.backends.cuda.matmul.allow_tf32
    prev_cudnn_tf32 = torch.backends.cudnn.allow_tf32
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.allow_tf32 = False
    try:
        result = mapper.loop(x, max_steps=3, adaptive_stopping=False)
        assert not result.stopped
        assert result.stop_step == result.executed_steps == 3
        assert not torch.backends.cuda.matmul.allow_tf32
        assert not torch.backends.cudnn.allow_tf32
    finally:
        torch.backends.cuda.matmul.allow_tf32 = prev_matmul_tf32
        torch.backends.cudnn.allow_tf32 = prev_cudnn_tf32
    config = AdaptiveStoppingConfig(cutoff=0, max_steps=2)
    assert mapper.loop(x, adaptive_stopping=config).executed_steps == 2


def test_preprocessing_metadata(tmp_path: Path) -> None:
    normal = tmp_path / "normal.png"
    upright = tmp_path / "upright.jpg"
    image = Image.new("RGB", (96, 48))
    image.save(normal)
    exif = image.getexif()
    exif[274] = 6
    image.save(upright, exif=exif)
    with pytest.raises(ValueError, match="aspect ratio"):
        load_image_sequence([normal, upright], long_side=48)
    sequence = load_image_sequence([upright], long_side=64)
    assert sequence.images.shape == (1, 3, 64, 32)
    transform = sequence.transforms[0]
    assert transform.path == upright and transform.exif_orientation == 6
    assert transform.source_hw == (96, 48) and transform.inference_hw == (
        64,
        32,
    )
    np.testing.assert_allclose(
        transform.source_to_inference @ [0, 0, 1], [-1 / 6, -1 / 6, 1]
    )
    assert load_image_sequence(
        [normal, upright], long_side=64, resize_policy="stretch"
    ).images.shape == (2, 3, 32, 64)
    with pytest.raises(ValueError, match="multiple"):
        inference_size_hw(32, 48, long_side=31)


def test_checkpoint_ignores_legacy_confidence_weights(tmp_path: Path) -> None:
    from safetensors.torch import save_file

    from tests.conftest import TINY_MODEL_CONFIG

    checkpoint = tmp_path / "tiny.safetensors"
    model = make_tiny_model()
    state = {
        key: value.contiguous() for key, value in model.state_dict().items()
    }
    state["dense_head.proj_conf.weight"] = torch.zeros(1, 1, 1, 1)
    state["dense_head.proj_conf.bias"] = torch.zeros(1)
    save_file(state, str(checkpoint))
    loaded = LoopMapper.from_checkpoint(
        checkpoint, device="cpu", model_config=TINY_MODEL_CONFIG
    )
    assert torch.equal(loaded.model.camera_token, model.camera_token)
    with pytest.raises(ValueError, match="invalid LoopMap model_config"):
        LoopMapper.from_checkpoint(
            checkpoint,
            device="cpu",
            model_config={**TINY_MODEL_CONFIG, "nope": 1},
        )


def test_decode_contract_is_explicit_fp32() -> None:
    pose = torch.tensor([[[0, 0, 0, 0, 0, 0, 1, 1, 1]]], dtype=torch.float32)
    depth = torch.ones(1, 1, 2, 2, dtype=torch.float32)
    for invalid in (0, float("inf"), float("nan")):
        bad = depth.clone()
        bad[..., 0, 0] = invalid
        with pytest.raises(ValueError, match="Predicted depth"):
            decode_cameras_and_points(pose, bad)
    original = torch.get_default_dtype()
    try:
        torch.set_default_dtype(torch.float64)
        assert all(
            t.dtype == torch.float32
            for t in decode_cameras_and_points(pose, depth)
        )
    finally:
        torch.set_default_dtype(original)
