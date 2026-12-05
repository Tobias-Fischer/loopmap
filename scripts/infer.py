#!/usr/bin/env python
# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Compatibility wrapper for ``loopmap-infer``."""

from loopmap.cli.infer import main
from loopmap.cli.infer import video_frames as video_frames

if __name__ == "__main__":
    main()
