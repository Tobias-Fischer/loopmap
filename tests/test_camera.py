# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Camera decoding helpers (``loopmap/utils/camera.py``).

Summary of tests in this file:
- test_quat_to_mat_is_a_rotation: unit quaternions (x, y, z, w) give orthonormal
  rotations with determinant 1, and the identity quaternion gives the identity;
  scaling a quaternion leaves its rotation unchanged.
- test_encoding_to_camera_round_trips_extrinsics_and_intrinsics: a pose encoding
  built from a known rotation, translation and fields of view decodes to that
  camera-from-world matrix and pinhole intrinsics.
- test_pixel_rays_include_intrinsics_skew: batched camera rays match K inverse
  for a camera with skew.
- test_encoding_validation_and_dtype: invalid VGGT channels fail clearly;
  both physical outputs preserve the input dtype.
- test_closed_form_inverse_se3_matches_matrix_inverse: torch and numpy inverses
  of rigid transforms equal the matrix inverse.
- test_matches_the_original_vggt_omega_decoding_bitwise: on random encodings the
  helpers equal the vggt-omega package's `encoding_to_camera`, `quat_to_mat` and
  `closed_form_inverse_se3` bit for bit (skipped without it).
"""

from __future__ import annotations

import math

import numpy as np
import pytest
import torch

from loopmap.utils.camera import (
    closed_form_inverse_se3,
    encoding_to_camera,
    pixel_rays,
    quat_to_mat,
)


def _random_encoding(seed: int = 0) -> torch.Tensor:
    generator = torch.Generator().manual_seed(seed)
    encoding = torch.randn(2, 5, 9, generator=generator)
    # Fields of view in radians
    encoding[..., 7:] = 0.5 + torch.rand(2, 5, 2, generator=generator)
    return encoding


def test_quat_to_mat_is_a_rotation() -> None:
    quaternions = torch.nn.functional.normalize(
        torch.randn(16, 4, generator=torch.Generator().manual_seed(0)), dim=-1
    )
    rotations = quat_to_mat(quaternions)
    identity = torch.eye(3).expand(16, 3, 3)
    torch.testing.assert_close(
        rotations @ rotations.transpose(-1, -2), identity, atol=1e-5, rtol=0
    )
    torch.testing.assert_close(
        torch.linalg.det(rotations), torch.ones(16), atol=1e-5, rtol=0
    )
    torch.testing.assert_close(
        quat_to_mat(torch.tensor([0.0, 0.0, 0.0, 1.0])), torch.eye(3)
    )
    torch.testing.assert_close(
        quat_to_mat(3.0 * quaternions), rotations, atol=1e-6, rtol=0
    )


def test_encoding_to_camera_round_trips_extrinsics_and_intrinsics() -> None:
    angle = 0.3  # rotation about z: quaternion (0, 0, sin(a/2), cos(a/2))
    encoding = torch.tensor(
        [
            [
                [
                    1.0,
                    -2.0,
                    3.0,
                    0.0,
                    0.0,
                    math.sin(angle / 2),
                    math.cos(angle / 2),
                    1.0,
                    1.2,
                ]
            ]
        ]
    )
    extrinsics, intrinsics = encoding_to_camera(encoding, (240, 320))
    expected_rotation = torch.tensor(
        [
            [math.cos(angle), -math.sin(angle), 0.0],
            [math.sin(angle), math.cos(angle), 0.0],
            [0.0, 0.0, 1.0],
        ]
    )
    torch.testing.assert_close(
        extrinsics[0, 0, :, :3], expected_rotation, atol=1e-6, rtol=0
    )
    torch.testing.assert_close(
        extrinsics[0, 0, :, 3], torch.tensor([1.0, -2.0, 3.0])
    )
    assert intrinsics[0, 0, 1, 1].item() == pytest.approx(
        120.0 / math.tan(0.5), rel=1e-6
    )
    assert intrinsics[0, 0, 0, 0].item() == pytest.approx(
        160.0 / math.tan(0.6), rel=1e-6
    )
    assert (
        intrinsics[0, 0, 0, 2].item(),
        intrinsics[0, 0, 1, 2].item(),
        intrinsics[0, 0, 2, 2].item(),
    ) == (160.0, 120.0, 1.0)
    assert (
        encoding_to_camera(encoding, (240, 320), build_intrinsics=False)[1]
        is None
    )


def test_pixel_rays_include_intrinsics_skew() -> None:
    intrinsics = torch.tensor(
        [[[2.0, 1.0, 0.0], [0.0, 3.0, 0.0], [0.0, 0.0, 1.0]]]
    )
    expected = torch.linalg.solve(intrinsics[0], torch.tensor([0.0, 1.0, 1.0]))
    torch.testing.assert_close(pixel_rays(intrinsics, 2, 2)[0, 1, 0], expected)


def test_encoding_validation_and_dtype() -> None:
    valid = _random_encoding().double()
    extrinsics, intrinsics = encoding_to_camera(valid, (32, 48))
    assert intrinsics.dtype == extrinsics.dtype == torch.float64
    for channel, replacement in [
        (slice(3, 7), 0),
        (0, float("nan")),
        (7, 0),
        (8, 3.5),
    ]:
        invalid = valid.clone()
        invalid[0, 0, channel] = replacement
        with pytest.raises(ValueError, match="finite poses"):
            encoding_to_camera(invalid, (32, 48))
    with pytest.raises(ValueError, match="VGGT"):
        encoding_to_camera(valid[..., :8], (32, 48))


def test_closed_form_inverse_se3_matches_matrix_inverse() -> None:
    extrinsics, _ = encoding_to_camera(_random_encoding().double(), (64, 96))
    flat = extrinsics.reshape(-1, 3, 4)
    full = torch.eye(4, dtype=torch.float64).repeat(len(flat), 1, 1)
    full[:, :3] = flat
    torch.testing.assert_close(
        closed_form_inverse_se3(flat), torch.linalg.inv(full), atol=1e-9, rtol=0
    )
    np.testing.assert_allclose(
        closed_form_inverse_se3(full.numpy()),
        np.linalg.inv(full.numpy()),
        atol=1e-9,
    )


def test_matches_the_original_vggt_omega_decoding_bitwise() -> None:
    pose_enc = pytest.importorskip("vggt_omega.utils.pose_enc")
    geometry = pytest.importorskip("vggt_omega.utils.geometry")
    rotation = pytest.importorskip("vggt_omega.utils.rotation")
    for seed in range(3):
        encoding = _random_encoding(seed)
        ours, theirs = (
            encoding_to_camera(encoding, (336, 512)),
            pose_enc.encoding_to_camera(encoding, (336, 512)),
        )
        assert torch.equal(ours[0], theirs[0]) and torch.equal(
            ours[1], theirs[1]
        )
        assert torch.equal(
            quat_to_mat(encoding[..., 3:7]),
            rotation.quat_to_mat(encoding[..., 3:7]),
        )
        flat = ours[0].reshape(-1, 3, 4)
        assert torch.equal(
            closed_form_inverse_se3(flat),
            geometry.closed_form_inverse_se3(flat),
        )
