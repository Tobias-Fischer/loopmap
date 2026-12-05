# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Sky segmentation for visualization, as in the VGGT / VGGT-Omega demos.

The model is ``skyseg.onnx`` (Hugging Face ``JianyuanWang/skyseg``; from
https://github.com/xiongzhu666/Sky-Segmentation-and-Post-processing), run with
ONNX Runtime on the CPU. The pre- and post-processing follow VGGT's
``segment_sky`` / ``run_skyseg``: the BGR image is resized to 320x320, converted
to RGB, ImageNet-standardized; the output is min-max normalized to [0, 255]
(uint8), resized back to the image size, and pixels below 32 are non-sky.
"""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np

SKYSEG_REPO = "JianyuanWang/skyseg"
SKYSEG_FILE = "skyseg.onnx"
_INPUT_SIZE = (320, 320)
_MEAN = np.array([0.485, 0.456, 0.406])
_STD = np.array([0.229, 0.224, 0.225])


def resolve_sky_model(path: str | Path | None = None) -> Path:
    """``path``, else ``$LOOPMAP_SKYSEG_MODEL``, else ``skyseg.onnx`` downloaded
    from Hugging Face."""
    path = path or os.environ.get("LOOPMAP_SKYSEG_MODEL")
    if path:
        path = Path(path).expanduser()
        if not path.is_file():
            raise FileNotFoundError(
                f"sky segmentation model is not a regular file: {path}"
            )
        return path
    from huggingface_hub import hf_hub_download

    return Path(hf_hub_download(SKYSEG_REPO, SKYSEG_FILE))


def run_skyseg(session, image_bgr: np.ndarray) -> np.ndarray:
    """The model's ``(320, 320)`` uint8 response for one BGR uint8 image (VGGT's
    ``run_skyseg``)."""
    import cv2

    resized = cv2.resize(image_bgr, dsize=_INPUT_SIZE)
    x = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32)
    x = (x / 255 - _MEAN) / _STD
    x = (
        x.transpose(2, 0, 1)
        .reshape(-1, 3, _INPUT_SIZE[1], _INPUT_SIZE[0])
        .astype("float32")
    )
    output = np.array(
        session.run(
            [session.get_outputs()[0].name], {session.get_inputs()[0].name: x}
        )
    ).squeeze()
    if output.shape != (_INPUT_SIZE[1], _INPUT_SIZE[0]):
        raise ValueError(f"unexpected sky model response shape: {output.shape}")
    if not np.isfinite(output).all():
        raise ValueError("sky model response is not finite")
    # A constant response does not distinguish sky from any other pixel.
    # Preserve the scene rather than masking out the whole image.
    low, high = float(output.min()), float(output.max())
    if low == high:
        return np.zeros(output.shape, dtype=np.uint8)
    output = (output.astype(np.float64) - low) / (high - low)
    return (output * 255).astype("uint8")


def non_sky_mask_from_response(
    response: np.ndarray, size_hw: tuple[int, int]
) -> np.ndarray:
    """Boolean non-sky mask at ``size_hw`` from the model response (VGGT's
    ``segment_sky``: response < 32)."""
    import cv2

    return cv2.resize(response, (size_hw[1], size_hw[0])) < 32


class SkySegmenter:
    """Non-sky masks of images with ``skyseg.onnx``."""

    def __init__(self, model_path: str | Path | None = None) -> None:
        import onnxruntime

        self.model_path = resolve_sky_model(model_path)
        self.session = onnxruntime.InferenceSession(
            str(self.model_path), providers=["CPUExecutionProvider"]
        )

    def non_sky_masks(self, images: np.ndarray) -> np.ndarray:
        """``(V, H, W)`` bool, True where not sky, for ``images`` ``(V, 3, H,
        W)`` RGB in [0, 1]."""
        masks = []
        for image in images:
            bgr = (
                (np.clip(np.transpose(image, (1, 2, 0)), 0, 1) * 255)
                .round()
                .astype(np.uint8)[..., ::-1]
            )
            masks.append(
                non_sky_mask_from_response(
                    run_skyseg(self.session, np.ascontiguousarray(bgr)),
                    image.shape[-2:],
                )
            )
        return np.stack(masks)
