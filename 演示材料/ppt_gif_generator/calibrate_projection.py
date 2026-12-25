# -*- coding: utf-8 -*-
"""Detect known landmark pins on clean_frontend_base.png and solve exact homography."""
from __future__ import annotations

import json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ASSETS = Path(__file__).resolve().parent / "assets"
BASE = np.array(Image.open(ASSETS / "clean_frontend_base.png"))


def find_blobs(mask: np.ndarray, min_px: int = 25) -> list[tuple[float, float, int]]:
    # Simple BFS connected components inside map region x=200..1580, y=120..920
    sub = mask[120:920, 200:1580].copy()
    visited = np.zeros_like(sub, dtype=bool)
    ys, xs = np.where(sub)
    pts = set(zip(ys.tolist(), xs.tolist()))
    blobs = []
    while pts:
        seed = next(iter(pts))
        stack = [seed]
        pts.remove(seed)
        comp = []
        while stack:
            cy, cx = stack.pop()
            comp.append((cx + 200, cy + 120))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    nb = (cy + dy, cx + dx)
                    if nb in pts:
                        pts.remove(nb)
                        stack.append(nb)
        if len(comp) >= min_px:
            arr = np.array(comp)
            # Bottom-center of pin tip (or centroid for warehouse/diamond)
            blobs.append((float(arr[:, 0].mean()), float(arr[:, 1].mean()), len(comp), float(arr[:, 1].max())))
    return sorted(blobs, key=lambda b: (round(b[0] / 30), b[1]))


def main() -> None:
    r, g, b = BASE[:, :, 0].astype(int), BASE[:, :, 1].astype(int), BASE[:, :, 2].astype(int)
    # Green customer pins (#22c55e -> high G, low R, low-mid B)
    green = (g > 150) & (r < 90) & (b < 130) & ((g - r) > 80)
    # Blue warehouse (#3b82f6)
    blue = (b > 200) & (r < 110) & (g > 90) & (g < 170)
    # Yellow landing pad (#eab308)
    yellow = (r > 200) & (g > 150) & (b < 60)
    # Purple rendezvous (#c084fc / #7e22ce)
    purple = (r > 110) & (b > 170) & (g < 140) & ((b - g) > 55)

    print("GREEN pins (cx, cy, area, y_max):")
    for x in find_blobs(green, 20): print(" ", tuple(round(v, 1) for v in x))
    print("BLUE warehouse:")
    for x in find_blobs(blue, 20): print(" ", tuple(round(v, 1) for v in x))
    print("YELLOW landing:")
    for x in find_blobs(yellow, 20): print(" ", tuple(round(v, 1) for v in x))
    print("PURPLE rendezvous:")
    for x in find_blobs(purple, 20): print(" ", tuple(round(v, 1) for v in x))


if __name__ == "__main__":
    main()
