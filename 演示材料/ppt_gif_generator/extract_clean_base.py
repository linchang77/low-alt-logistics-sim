# -*- coding: utf-8 -*-
"""Extract clean frontend UI shell + spotless Cesium Shanghai basemap via median."""
from __future__ import annotations

import subprocess
from pathlib import Path
import imageio_ffmpeg
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
VID = ROOT / "演示材料" / "2026-09-21 16-05-41.mp4"
OUT_DIR = Path(__file__).resolve().parent / "assets"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def main() -> None:
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    # Sample 9 frames spanning 05:18..05:40 where camera is 100% locked
    stamps = [
        "00:05:18.5", "00:05:20.5", "00:05:22.5", "00:05:25.0",
        "00:05:27.5", "00:05:30.0", "00:05:33.0", "00:05:36.0", "00:05:39.0",
    ]
    frames = []
    tmp = OUT_DIR / "_tmp.png"
    for ts in stamps:
        subprocess.run(
            [ff, "-y", "-ss", ts, "-i", str(VID), "-vf", "crop=1920:948:0:80", "-frames:v", "1", str(tmp)],
            check=True, capture_output=True,
        )
        frames.append(np.array(Image.open(tmp), dtype=np.uint8))
    tmp.unlink(missing_ok=True)

    # Pixel-wise median across frames erases moving UAV, UGV, and mouse cursor!
    stack = np.stack(frames, axis=0)
    clean_base = np.median(stack, axis=0).astype(np.uint8)
    # Use frame 05:22.5 (running state, no toast, clean control bar) for top/left chrome
    chrome_ref = frames[2]
    # Patch rendezvous area from frame 0 (05:18.5) before UGV arrived there
    clean_base[520:630, 1000:1220, :] = frames[0][520:630, 1000:1220, :]
    # Keep clean top header + left sidebar + control bar (y < 104 or x < 200)
    clean_base[:104, :, :] = chrome_ref[:104, :, :]
    clean_base[:, :200, :] = chrome_ref[:, :200, :]

    out_path = OUT_DIR / "clean_frontend_base.png"
    Image.fromarray(clean_base).save(out_path)
    print("Saved spotless base:", out_path, clean_base.shape)


if __name__ == "__main__":
    main()
