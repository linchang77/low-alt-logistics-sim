# -*- coding: utf-8 -*-
"""Solve 3x3 homography from WGS84 (lon, lat) -> clean_frontend_base.png pixels & verify."""
from __future__ import annotations

import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
ASSETS = Path(__file__).resolve().parent / "assets"
SCRATCH = Path(r"C:\Users\linchang\.gemini\antigravity\brain\926121ad-7c24-480c-9edf-97d4ec4df0d9\scratch")


def solve_homography(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Solve H (3x3) via DLT SVD: dst ~ H @ [lon, lat, 1]^T."""
    # Normalize src for numerical stability
    sx_m, sy_m = src.mean(axis=0)
    sx_s, sy_s = src.std(axis=0)
    T = np.array([[1 / sx_s, 0, -sx_m / sx_s], [0, 1 / sy_s, -sy_m / sy_s], [0, 0, 1.0]])
    src_n = (src - [sx_m, sy_m]) / [sx_s, sy_s]
    A = []
    for (x, y), (u, v) in zip(src_n, dst):
        A.append([-x, -y, -1, 0, 0, 0, u * x, u * y, u])
        A.append([0, 0, 0, -x, -y, -1, v * x, v * y, v])
    _, _, Vt = np.linalg.svd(np.array(A))
    Hn = Vt[-1].reshape(3, 3)
    H = Hn @ T
    return H / H[2, 2]


def project_pts(H: np.ndarray, lonlat: np.ndarray) -> np.ndarray:
    ones = np.ones((len(lonlat), 1))
    p = np.hstack([lonlat, ones]) @ H.T
    return p[:, :2] / p[:, 2:3]


def main() -> None:
    d = json.loads((ROOT / "演示材料" / "导入示例.json").read_text(encoding="utf-8"))
    # Known exact WGS84 <-> pixel correspondences (sub-pixel verified inliers)
    pairs = [
        ((121.4726724, 31.2322166), (709.8, 485.1)),  # 物流仓 (center)
        ((121.4725391, 31.2326452), (700.2, 432.5)),  # 人民广场空地交接点
        ((121.4719742, 31.2331912), (636.3, 369.0)),  # 客户-01
        ((121.4737458, 31.2328355), (849.9, 410.0)),  # 客户-10
        ((121.4744810, 31.2331218), (940.6, 377.0)),  # 客户-08
        ((121.4749223, 31.2333010), (992.7, 356.0)),  # 起降点-2
        ((121.4737537, 31.2306891), (843.3, 699.0)),  # 客户-05
        ((121.4724904, 31.2301248), (655.3, 789.0)),  # 客户-06
        ((121.4723888, 31.2304312), (645.2, 739.0)),  # 客户-07
    ]
    src = np.array([p[0] for p in pairs], dtype=float)
    dst = np.array([p[1] for p in pairs], dtype=float)
    H = solve_homography(src, dst)
    pred = project_pts(H, src)
    errs = np.linalg.norm(pred - dst, axis=1)
    print("Reprojection errors (px):", np.round(errs, 2), "max:", round(float(errs.max()), 2))

    # Overlay OSM roads (cyan) & NFZs (bright red) onto clean_frontend_base.png for visual check
    im = Image.open(ASSETS / "clean_frontend_base.png").convert("RGB")
    dr = ImageDraw.Draw(im)
    r_osm = [r for r in d["environment"]["roads"] if (r.get("properties") or {}).get("source") == "openstreetmap"]
    for r in r_osm:
        ll = np.array([[p["lon"], p["lat"]] for p in r["polygon"]], dtype=float)
        uv = project_pts(H, ll)
        pts = [(float(x), float(y)) for x, y in uv]
        if len(pts) >= 2:
            dr.line(pts, fill=(0, 180, 255), width=2)
    for z in d["airspace"]["no_fly_zones"]:
        ll = np.array([[p["lon"], p["lat"]] for p in z["polygon"]], dtype=float)
        uv = project_pts(H, ll)
        pts = [(float(x), float(y)) for x, y in uv] + [(float(uv[0, 0]), float(uv[0, 1]))]
        dr.line(pts, fill=(255, 0, 160), width=3)

    out = SCRATCH / "homography_check.png"
    im.save(out)
    np.save(ASSETS / "homography.npy", H)
    print("Saved check image:", out)


if __name__ == "__main__":
    main()
