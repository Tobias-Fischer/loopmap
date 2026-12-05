# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Convert a saved LoopMap NPZ pass to a COLMAP reconstruction archive."""

import argparse
from pathlib import Path
from zipfile import BadZipFile

import numpy as np
from numpy.lib.npyio import NpzFile

from loopmap.cli._arguments import output_file
from loopmap.utils.colmap import write_colmap_zip

REQUIRED_ARRAYS = ("camera_to_world", "intrinsics", "points", "images")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="LoopMap reconstruction .npz")
    parser.add_argument("output", type=Path, help="destination .zip archive")
    parser.add_argument("--max-points", type=int, default=100_000)
    args = parser.parse_args()
    if args.output.suffix.lower() != ".zip":
        parser.error("output must end in .zip")
    if args.max_points < 0:
        parser.error("--max-points must be nonnegative")
    try:
        output_file(args.output)
        if args.input.resolve() == args.output.resolve():
            raise ValueError("input and output must be different files")
        data = np.load(args.input, allow_pickle=False)
        if not isinstance(data, NpzFile):
            raise ValueError("input must be a LoopMap .npz archive")
        with data:
            missing = [key for key in REQUIRED_ARRAYS if key not in data.files]
            if missing:
                raise ValueError(
                    f"NPZ is missing required arrays: {', '.join(missing)}"
                )
            write_colmap_zip(
                args.output,
                max_points=args.max_points,
                **{key: data[key] for key in REQUIRED_ARRAYS},
            )
    except (BadZipFile, EOFError, OSError, TypeError, ValueError) as error:
        parser.error(str(error))
    print(f"Wrote {args.output}")


if __name__ == "__main__":
    main()
