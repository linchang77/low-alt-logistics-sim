# -*- coding: utf-8 -*-
"""Generate 1:1 frontend-UI GIFs for 10-UAV and 10-UAV+5-UGV cooperative delivery."""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))

from frontend_scene import build_frontend_scene
from air_ground_sim import run_frontend_sim
from frontend_ui_renderer import FrontendRenderer

SCRATCH = Path(r"C:\Users\linchang\.gemini\antigravity\brain\926121ad-7c24-480c-9edf-97d4ec4df0d9\scratch\fe_gif")


def render_scenario_gif(
    mode: str, order_count: int, n_frames: int, fps: int, hold_s: float, out_name: str,
) -> Path:
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    scene = build_frontend_scene(order_count=order_count)
    sim = run_frontend_sim(scene, mode=mode, dt=1.0)
    snaps = sim["snapshots"]
    renderer = FrontendRenderer(scene, mode=mode, duration_s=sim["duration_s"])

    tmp_dir = SCRATCH / f"frames_{mode}"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    # Sample evenly spaced snapshots across the entire simulation
    idxs = [int(round(i * (len(snaps) - 1) / (n_frames - 1))) for i in range(n_frames)]
    for fi, si in enumerate(idxs):
        is_end = (si == len(snaps) - 1)
        hist = snaps[: si + 1 : max(1, (si + 1) // 40)]
        if not hist or hist[-1] is not snaps[si]:
            hist.append(snaps[si])
        im = renderer.render_frame(snaps[si], hist, is_finished=is_end)
        im.save(tmp_dir / f"f_{fi:04d}.png")
        if fi in (0, n_frames // 3, int(n_frames * 0.65), n_frames - 1):
            im.save(SCRATCH / f"preview_{mode}_{fi:04d}.png")

    out_gif = ROOT / "演示材料" / out_name
    palette = SCRATCH / f"pal_{mode}.png"
    vf = f"scale=1280:-1:flags=lanczos,tpad=stop_mode=clone:stop_duration={hold_s}"
    inp = str(tmp_dir / "f_%04d.png")

    subprocess.run([
        ff, "-y", "-framerate", str(fps), "-i", inp,
        "-vf", f"{vf},palettegen=max_colors=256:stats_mode=diff",
        str(palette),
    ], check=True, capture_output=True)

    subprocess.run([
        ff, "-y", "-framerate", str(fps), "-i", inp, "-i", str(palette),
        "-lavfi", f"{vf} [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle",
        "-loop", "0", str(out_gif),
    ], check=True, capture_output=True)

    shutil.rmtree(tmp_dir, ignore_errors=True)
    size_mb = out_gif.stat().st_size / (1024 * 1024)
    dur_s = n_frames / fps + hold_s
    print(
        f"[{mode}] T={sim['duration_s']:.0f}s | Orders={sim['delivered_orders']}/{sim['total_orders']} | "
        f"Handoffs={sim['handoffs_done']}/{sim['handoffs_total']} | "
        f"GIF={out_gif.name} ({size_mb:.2f} MB, {dur_s:.1f}s)"
    )
    return out_gif


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    render_scenario_gif("multi_uav", order_count=32, n_frames=165, fps=12, hold_s=1.8, out_name="多无人机协同配送_10UAV.gif")
    render_scenario_gif("air_ground", order_count=36, n_frames=195, fps=12, hold_s=2.0, out_name="空地协同配送_10UAV_5UGV.gif")


if __name__ == "__main__":
    main()
