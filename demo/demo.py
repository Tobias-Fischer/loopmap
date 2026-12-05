#!/usr/bin/env python
# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Compatibility wrapper for ``loopmap-demo``."""

from loopmap.cli.demo import main
from loopmap.cli.demo import parse_steps as parse_steps

if __name__ == "__main__":
    main()
