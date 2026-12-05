# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

# Summary of tests in this file:
# - Strided image inputs give the same DINO patch tokens as contiguous inputs.
# - Dense-head configuration and frame/patch/channel shape checks fail early.
# - Dense eval positional caching preserves predictions and is local to a call.
# - Layer-scale initialization (including zero) and causal reset work.
# - Attention and SwiGLU dropout knobs affect train but not eval forwards.
# - ViT reuses RoPE in eval, not in training, and does not silently drop crops.
# - LoopMap layer bounds, CameraHead guards, and eval-mode checks fail fast.

import pytest
import torch

from loopmap.models.heads import dense_head as dense_head_module
from loopmap.models.heads.dense_head import DenseHead
from loopmap.models.layers import (
    CausalSelfAttentionBlock,
    LayerScale,
    SelfAttention,
    SelfAttentionBlock,
    SwiGLUFFN,
)
from loopmap.models.layers.image_encoder import ImageEncoder
from loopmap.models.layers.vision_transformer import DinoVisionTransformer


@torch.no_grad()
def test_image_encoder_accepts_strided_batch_frames():
    encoder = ImageEncoder(embed_dim=64).eval()
    images = torch.rand(3, 2, 3, 32, 48).transpose(0, 1)
    assert not images.is_contiguous()
    expected = encoder(images.contiguous())
    assert expected.shape == (6, 6, 64)
    torch.testing.assert_close(encoder(images), expected, atol=0, rtol=0)


def _dense_head(**overrides):
    options = dict(
        dim_in=8,
        patch_size=4,
        features=4,
        out_channels=(4, 4, 8, 8),
        intermediate_layer_idx=(0, 1, 2, 3),
    )
    return DenseHead(**(options | overrides))


@pytest.mark.parametrize(
    ("option", "value"),
    [
        ("intermediate_layer_idx", (0, 1, 3)),
        ("intermediate_layer_idx", (0, 0, 2, 3)),
        ("intermediate_layer_idx", (0, 2, 1, 3)),
        ("intermediate_layer_idx", (-1, 1, 2, 3)),
        ("intermediate_layer_idx", (0, 1, 2, 3, 4)),
        ("out_channels", (4, 4, 4)),
        ("out_channels", (4, 6, 8, 8)),
        ("features", 6),
        ("patch_size", 0),
    ],
)
def test_dense_head_rejects_bad_configuration(option, value):
    with pytest.raises(ValueError, match=option):
        _dense_head(**{option: value})


def test_dense_head_checks_axes_before_flattening():
    head = _dense_head()
    images = torch.zeros(1, 2, 3, 8, 12)
    cache = torch.zeros(1, 2, 7, 8)
    # The total patch count is right; only the per-image shape is wrong.
    with pytest.raises(ValueError, match=r"layer 0.*\(1, 2, 7, 8\)"):
        head([torch.zeros(1, 1, 13, 8), cache, cache, cache], images, 1)
    with pytest.raises(ValueError, match=r"layer 0.*\(1, 2, 7, 8\)"):
        head([torch.zeros(1, 2, 7, 4), cache, cache, cache], images, 1)
    with pytest.raises(ValueError, match="did not cache layer 3"):
        head([cache] * 3, images, 1)
    with pytest.raises(ValueError, match="divisible by patch_size"):
        head([cache] * 4, torch.zeros(1, 2, 3, 9, 13), 1)


@torch.no_grad()
def test_dense_position_cache_is_exact_and_local(monkeypatch):
    head = _dense_head().eval()
    cache = [torch.randn(1, 5, 7, 8) for _ in range(4)]
    images = torch.zeros(1, 5, 3, 8, 12)
    shapes = []
    original = dense_head_module.position_grid_to_embed

    def trace(grid, dim):
        shapes.append((grid.shape, dim))
        return original(grid, dim)

    monkeypatch.setattr(dense_head_module, "position_grid_to_embed", trace)
    # DenseHead has no train-dependent arithmetic; switching the mode lets us
    # compare against the exact same chunking with positional caching disabled.
    head.train()
    expected = head(cache, images, 1, frames_chunk_size=2)
    assert len(shapes) == 15
    head.eval()
    shapes.clear()
    actual = head(cache, images, 1, frames_chunk_size=2)
    assert len(shapes) == len(set(shapes)) == 3
    torch.testing.assert_close(actual, expected, atol=0, rtol=0)
    shapes.clear()
    head(cache, images, 1, frames_chunk_size=2)
    assert len(shapes) == 3


def test_layer_scale_initializes_and_causal_block_resets():
    scale = LayerScale(4, init_values=0.25)
    torch.testing.assert_close(scale.gamma, torch.full((4,), 0.25))
    vector = torch.arange(4.0)
    torch.testing.assert_close(LayerScale(4, init_values=vector).gamma, vector)
    block = CausalSelfAttentionBlock(8, 2, ls_init_value=0.25)
    with torch.no_grad():
        block.ls1.gamma.fill_(float("nan"))
        block.ls2.gamma.fill_(float("nan"))
    block.init_weights()
    assert torch.isfinite(block(torch.ones(2, 3, 8))).all()
    residual = SelfAttentionBlock(8, 2, init_values=0.0)
    x = torch.randn(2, 3, 8)
    torch.testing.assert_close(residual(x), x, atol=0, rtol=0)


@pytest.mark.parametrize("dropout", ["attn_drop", "proj_drop"])
def test_self_attention_dropout_applies_in_tensor_and_list_paths(dropout):
    layer = SelfAttention(8, 2, proj_bias=False, **{dropout: 1.0})
    inputs = [torch.randn(2, 4, 8), torch.randn(1, 3, 8)]
    for tensor_output, list_output in zip(
        [layer(x) for x in inputs], layer.forward_list(inputs), strict=True
    ):
        assert tensor_output.count_nonzero() == list_output.count_nonzero() == 0
    layer.eval()
    outputs = layer.forward_list(inputs)
    for x, output in zip(inputs, outputs, strict=True):
        assert output.count_nonzero() > 0
        torch.testing.assert_close(output, layer(x))
    with pytest.raises(ValueError, match="one RoPE entry"):
        SelfAttentionBlock(8, 2)(inputs, [None])


def test_drop_path_preserves_residual_dtype_under_autocast():
    layer = SelfAttentionBlock(16, 4, attn_drop=0.1, drop=0.1, drop_path=0.5)
    x = torch.randn(4, 3, 16, requires_grad=True)
    with torch.autocast("cpu", dtype=torch.bfloat16):
        y = layer(x)
    assert y.dtype == torch.float32
    y.sum().backward()
    assert torch.isfinite(x.grad).all()


def test_swiglu_honors_dropout():
    layer = SwiGLUFFN(8, drop=1.0)
    x = torch.randn(2, 3, 8)
    assert (
        layer(x).count_nonzero()
        == layer.forward_list([x])[0].count_nonzero()
        == 0
    )
    assert layer.eval()(x).count_nonzero() > 0


@torch.no_grad()
def test_vit_rope_reuse_is_eval_only():
    vit = DinoVisionTransformer(
        embed_dim=16,
        num_heads=2,
        depth=3,
        pos_embed_rope_jitter_coords=2.0,
    )
    vit.init_weights()
    x = torch.randn(1, 3, 32, 48)
    rope_outputs = []
    vit.rope_embed.register_forward_hook(
        lambda _module, _inputs, output: rope_outputs.append(output)
    )
    vit.train()
    vit.forward_features(x)
    assert len(rope_outputs) == 3
    assert not torch.equal(rope_outputs[0][0], rope_outputs[1][0])
    rope_outputs.clear()
    vit.eval()
    cached = vit.forward_features(x)["x_norm_patchtokens"]
    assert len(rope_outputs) == 1
    # Keep the RoPE module in eval, but request the uncached training schedule.
    vit.train()
    vit.rope_embed.eval()
    uncached = vit.forward_features(x)["x_norm_patchtokens"]
    torch.testing.assert_close(cached, uncached, atol=0, rtol=0)
    vit.eval()
    assert len(vit.forward_features([x, x])) == 2
    with pytest.raises(ValueError, match="one mask entry"):
        vit.forward_features([x, x], [None])


def test_loopmap_camera_head_and_block_validation():
    import numpy as np

    from loopmap.models import LoopMap
    from loopmap.models.heads.camera_head import CameraHead
    from loopmap.models.memory_efficient_inference import (
        MemoryEfficientInference,
    )
    from tests.conftest import make_tiny_model

    with pytest.raises(ValueError, match="cached_layer_indices"):
        LoopMap(
            patch_size=8,
            embed_dim=16,
            depth=4,
            num_heads=2,
            num_register_tokens=2,
            register_attention_block_indices=(0,),
            cached_layer_indices=(0, 1, 3, 5),
        )
    head = CameraHead(dim_in=32)
    with pytest.raises(ValueError, match="must not be empty"):
        head([], patch_token_start=1)
    with pytest.raises(ValueError, match="positive integer"):
        head([torch.randn(1, 2, 4, 32)], patch_token_start=0)
    # DenseHead accepts numpy integer scalars consistently with positive_int.
    dense = DenseHead(
        dim_in=8,
        patch_size=4,
        features=8,
        out_channels=(8, 8, 8, 8),
        intermediate_layer_idx=(np.int64(0), np.int64(1), 2, 3),
    )
    assert dense.intermediate_layer_idx == [0, 1, 2, 3]
    # SelfAttentionBlock._forward_list accepts default rope_list=None in eval.
    block = SelfAttentionBlock(dim=16, num_heads=2).eval()
    assert len(block._forward_list([torch.randn(1, 3, 16)])) == 1
    # Memory-efficient mode rejects train() before running image_encoder.
    model = make_tiny_model().train()
    model.memory_efficient_inference = MemoryEfficientInference()
    encoded = False

    def spy(_m, _inp):
        nonlocal encoded
        encoded = True

    model.image_encoder.register_forward_pre_hook(spy)
    with torch.no_grad(), pytest.raises(RuntimeError, match="eval mode"):
        model(torch.rand(1, 2, 3, 32, 48))
    assert not encoded
