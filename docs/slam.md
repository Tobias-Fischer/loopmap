# Offline keyframe SLAM

`python demo/demo_slam.py --checkpoint loopmap.safetensors --video walk.mp4 --output walk-run`
reconstructs the keyframes together as one batch. It does not track every frame.
Each other camera pose uses rotation slerp and linear translation between the
neighboring keyframes; focal lengths and principal points are also interpolated.
Fast motion, cuts, and sparse overlap can invalidate this approximation. Only
keyframes have depth and 3D points.

## Sampling and resources

The first and last frames count toward both the token budget and `--max-keyframes`.
The token budget counts image patches, not bytes, and does not guarantee that a
particular GPU/model configuration fits. `--token-budget 0` disables it.
`--keyframe-hz` and `--min-keyframe-hz` constrain the **nominal** stride using
the stream's nominal rate, not each gap in the timeline. The forced last frame
can shorten the final interval. An explicit `--min-keyframe-hz` may override
either cap or the nominal maximum rate; `--stride` bypasses automatic selection.
For image folders, name frames in lexicographic time order (e.g. `000012.jpg`).

Scene export requires `trimesh` (`pip install trimesh`) or `--no-scene`. The
point cap limits the PLY/GLB size, not the keyframe reconstruction stored in
NPZ. Use a new output directory for each run; the CLI does not reuse an
existing directory.

## Time, poses, and files

- Video uses the original presentation timestamps in seconds when OpenCV's
  decoder reports a complete, strictly increasing timeline. Otherwise the CLI
  warns and uses container FPS, or frame indices if FPS is unavailable. An
  explicit `--fps` forces constant-rate timestamps even for video. Image
  folders use `--fps` if given, or frame indices (not seconds) otherwise.
- `trajectory.npz` contains frame names, keyframe positions/mask, timestamps,
  `timestamp_source`, the adaptive `stop_step`, and `trajectory_step` identifying
  the pass behind the unsuffixed camera arrays. `camera_to_world_K<k>` holds the
  poses for each decoded pass. `trajectory_tum.txt` uses the same times and
  camera-to-world poses, with quaternion components in `(x, y, z, w)` order.
- Poses are camera-to-world in OpenCV axes (+X right, +Y down, +Z forward),
  relative to frame 0 and up to global scale. Intrinsics refer to the inference
  image size (`summary.json`) with integer pixel centers; they do not refer to
  the original image grid. `keyframes_K_stop.npz` and optional additional pass
  files contain only reconstructed keyframes. The GLB changes axes and centers
  the scene for display; use the NPZ/TUM for quantitative evaluation.
- Python: import `run_keyframe_slam` from `loopmap.slam`. To continue, pass
  `resume=result.loop.state` from a SLAM call made with `return_state=True`,
  the same keyframe positions and number of frames, and no images. Omit `timestamps` to reuse the saved
  timeline. A resumed call that already passed its adaptive stop still reports
  that historical stop; `trajectory_step` identifies which newly decoded pass
  backs the returned cameras.
