# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Subprocess entry point for ParallelLoopMapper workers."""

import argparse
from pathlib import Path

from loopmap.sequence_parallel import _run_worker


def main() -> None:
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--worker-spec", required=True, type=Path)
    args = parser.parse_args()
    _run_worker(args.worker_spec)


if __name__ == "__main__":
    main()
