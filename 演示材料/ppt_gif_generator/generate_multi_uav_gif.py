# -*- coding: utf-8 -*-
"""Generate PPT-ready multi-UAV cooperative delivery GIF and final PNG."""
from __future__ import annotations

import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))

from scene_loader import load_shanghai_scene
from multi_uav_sim import run_multi_uav_simulation
from vector_renderer import MultiUAVRenderer


def build_shared_palette(sample_frames: list[Image.Image]) -> Image.Image:
    """Create a 256-color palette covering early, mid, and final states."""
    w, h = sample_frames[0].size
    strip = Image.new("RGB", (w, h * len(sample_frames)))
    for idx, im in enumerate(sample_frames):
        strip.paste(im, (0, idx * h))
    return strip.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def main() -> None:
    scene_path = ROOT / "演示材料" / "导入示例.json"
    out_dir = ROOT / "演示材料" / "ppt_outputs"
    out_dir.mkdir(parents=True, exist_ok=True)
    scratch = Path(r"C:\Users\linchang\.gemini\antigravity\brain\926121ad-7c24-480c-9edf-97d4ec4df0d9\scratch")
    scratch.mkdir(parents=True, exist_ok=True)

    scene = load_shanghai_scene(scene_path)
    sim = run_multi_uav_simulation(scene, dt=1.0)
    snaps = sim["snapshots"]
    print(
        f"Sim done: T={sim['duration_s']:.0f}s | "
        f"Orders={sim['delivered_orders']}/{sim['total_orders']} | "
        f"Conflicts={sim['conflicts']} | Snaps={len(snaps)}"
    )

    renderer = MultiUAVRenderer(scene, sim["duration_s"])
    # Pick ~140 smoothly spaced frames (~11.8s motion + 0.5s start + 2.7s hold = 15.0s)
    n_target = 140
    idxs = sorted({int(round(i * (len(snaps) - 1) / (n_target - 1))) for i in range(n_target)})
    rgb_frames = [renderer.render_frame(snaps[i]) for i in idxs]

    # Save lossless final PNG & diagnostic keyframes
    final_png = out_dir / "multi_uav_delivery_final.png"
    rgb_frames[-1].save(final_png, format="PNG", optimize=True)
    for tag, pos in [("kf_00", 0), ("kf_25", len(rgb_frames) // 4), ("kf_55", int(len(rgb_frames) * 0.55)), ("kf_100", -1)]:
        rgb_frames[pos].save(scratch / f"{tag}.png")

    # Quantize with shared palette (zero color flicker, crisp lines/text)
    palette_ref = build_shared_palette([rgb_frames[0], rgb_frames[len(rgb_frames) // 3], rgb_frames[len(rgb_frames) * 2 // 3], rgb_frames[-1]])
    pal_frames = [
        im.quantize(palette=palette_ref, dither=Image.Dither.NONE)
        for im in rgb_frames
    ]

    # Frame durations: 85 ms each (~11.8 fps), initial pause 500 ms, final hold 2700 ms
    durations = [500] + [85] * (len(pal_frames) - 2) + [2700]
    gif_path = out_dir / "multi_uav_delivery.gif"
    pal_frames[0].save(
        gif_path,
        save_all=True,
        append_images=pal_frames[1:],
        duration=durations,
        loop=0,
        optimize=True,
    )
    size_mb = gif_path.stat().st_size / (1024 * 1024)
    total_s = sum(durations) / 1000.0
    print(f"Saved GIF: {gif_path} ({size_mb:.2f} MB, {len(pal_frames)} frames, {total_s:.1f}s)")
    print(f"Saved PNG: {final_png}")


if __name__ == "__main__":
    main()
