# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""LoopMap: looped VGGT-Omega refinement of multi-view 3D reconstruction."""

from ._version import __version__ as __version__
from .inference import (
    ImageSequence,
    ImageTransform,
    LoopMapper,
    LoopResult,
    LoopState,
    Reconstruction,
    load_image_sequence,
    load_images,
)
from .models import LoopMap
from .models.adaptive_stopping import AdaptiveStoppingConfig
from .models.memory_efficient_inference import MemoryEfficientInference
from .models.sequence_parallel_inference import SequenceParallelInference
from .sequence_parallel import ParallelLoopMapper

__all__ = [
    "AdaptiveStoppingConfig",
    "ImageSequence",
    "ImageTransform",
    "LoopMap",
    "LoopMapper",
    "LoopResult",
    "LoopState",
    "MemoryEfficientInference",
    "ParallelLoopMapper",
    "Reconstruction",
    "SequenceParallelInference",
    "load_image_sequence",
    "load_images",
]
