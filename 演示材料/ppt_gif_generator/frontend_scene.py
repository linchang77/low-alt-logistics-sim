# -*- coding: utf-8 -*-
"""Viewport-calibrated Shanghai scene aligned 1:1 with clean_frontend_base.png."""
from __future__ import annotations

import json
import math
import random
from pathlib import Path
import numpy as np

from road_graph import OsmRoadGraph, LON_M, LAT_M

ROOT = Path(__file__).resolve().parents[2]
ASSETS = Path(__file__).resolve().parent / "assets"


class MapProjector:
    """Exact 3x3 homography projector between local meters (origin=depot) and UI pixels."""

    def __init__(self, origin_lon: float, origin_lat: float) -> None:
        self.origin_lon = origin_lon
        self.origin_lat = origin_lat
        self.H = np.load(ASSETS / "homography.npy")
        self.H_inv = np.linalg.inv(self.H)

    def xy_to_lonlat(self, xy: tuple[float, float]) -> tuple[float, float]:
        return (self.origin_lon + xy[0] / LON_M, self.origin_lat + xy[1] / LAT_M)

    def lonlat_to_xy(self, lon: float, lat: float) -> tuple[float, float]:
        return ((lon - self.origin_lon) * LON_M, (lat - self.origin_lat) * LAT_M)

    def xy_to_px(self, xy: tuple[float, float], altitude_m: float = 0.0) -> tuple[float, float]:
        lon, lat = self.xy_to_lonlat(xy)
        v = self.H @ np.array([lon, lat, 1.0])
        u, w = float(v[0] / v[2]), float(v[1] / v[2])
        if altitude_m > 0.0:
            # Subtle 3D Cesium altitude perspective lift matching extruded NFZs
            u -= altitude_m * 0.05
            w -= altitude_m * 0.28
        return (u, w)

    def px_to_xy(self, u: float, v: float) -> tuple[float, float]:
        p = self.H_inv @ np.array([u, v, 1.0])
        return self.lonlat_to_xy(float(p[0] / p[2]), float(p[1] / p[2]))

    def in_viewport(self, xy: tuple[float, float]) -> bool:
        u, v = self.xy_to_px(xy, 0.0)
        if not (255.0 <= u <= 1530.0 and 155.0 <= v <= 895.0):
            return False
        # Avoid top-left floating layer box, top-right trajectory buttons, & bottom-right zoom
        if u < 330.0 and v < 315.0:
            return False
        if u > 1380.0 and v < 230.0:
            return False
        if u > 1490.0 and v > 780.0:
            return False
        return True


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _point_in_poly(p: tuple[float, float], poly: list[tuple[float, float]]) -> bool:
    inside = False
    px, py = poly[-1]
    for cx, cy in poly:
        if (cy > p[1]) != (py > p[1]):
            if p[0] < (px - cx) * (p[1] - cy) / (py - cy) + cx:
                inside = not inside
        px, py = cx, cy
    return inside


def build_frontend_scene(order_count: int = 32, seed: int = 202609) -> dict:
    raw = json.loads((ROOT / "演示材料" / "导入示例.json").read_text(encoding="utf-8"))
    wh = raw["facilities"]["warehouses"][0]["position"]
    proj = MapProjector(float(wh["lon"]), float(wh["lat"]))

    b_osm = [
        {
            "name": b.get("name", ""),
            "height_m": float((b.get("properties") or {}).get("height_m") or 10.0),
            "poly": [proj.lonlat_to_xy(p["lon"], p["lat"]) for p in b["polygon"]],
        }
        for b in raw["environment"]["buildings"]
        if (b.get("properties") or {}).get("source") == "openstreetmap" and len(b.get("polygon") or []) >= 3
    ]
    r_osm = [
        [proj.lonlat_to_xy(p["lon"], p["lat"]) for p in r["polygon"]]
        for r in raw["environment"]["roads"]
        if (r.get("properties") or {}).get("source") == "openstreetmap" and len(r.get("polygon") or []) >= 2
    ]
    nfzs = [
        {
            "name": z.get("name", ""),
            "poly": [proj.lonlat_to_xy(p["lon"], p["lat"]) for p in z["polygon"]],
        }
        for z in raw["airspace"]["no_fly_zones"]
        if len(z.get("polygon") or []) >= 3
    ]

    road_graph = OsmRoadGraph(r_osm)
    depot = (0.0, 0.0)

    # Exact 10 visible pins already drawn on clean_frontend_base.png (back-projected!)
    existing_px = [
        ("上海配送客户-01", 636.3, 369.0),
        ("上海配送客户-02", 385.7, 623.0),
        ("上海配送客户-03", 779.6, 280.0),
        ("上海配送客户-04", 931.6, 438.0),
        ("上海配送客户-05", 843.3, 699.0),
        ("上海配送客户-06", 655.3, 789.0),
        ("上海配送客户-07", 645.2, 739.0),
        ("上海配送客户-08", 940.6, 377.0),
        ("上海配送客户-09", 688.0, 398.0),
        ("上海配送客户-10", 849.9, 410.0),
    ]
    # 5 road-snapped rendezvous points spread across all 4 quadrants of the visible map
    rv_specs = [
        ("RV-1", "上海道路交接点-UGV演示", 1107.0, 588.0, False),
        ("RV-2", "人民广场空地交接点", 700.2, 432.5, False),
        ("RV-3", "延安东路东侧交接点", 1370.0, 428.0, True),
        ("RV-4", "人民大道西侧交接点", 455.0, 468.0, True),
        ("RV-5", "福州路北侧交接点", 972.0, 248.0, True),
    ]
    rendezvous = []
    for rid, name, u, v, draw_pin in rv_specs:
        raw_xy = proj.px_to_xy(u, v)
        snapped = road_graph.nodes[road_graph.snap(raw_xy)] if draw_pin else raw_xy
        # Ensure RV-1 also snaps nicely onto Yan'an road graph for smooth UGV driving
        if rid == "RV-1":
            snapped = road_graph.nodes[road_graph.snap(raw_xy)]
        rendezvous.append({"id": rid, "name": name, "xy": snapped, "draw_pin": draw_pin})

    orders: list[dict] = []
    used_xy: list[tuple[float, float]] = []
    rng = random.Random(seed)
    tall_b = [b for b in b_osm if b["height_m"] > 35.0]

    for idx, (name, u, v) in enumerate(existing_px, start=1):
        xy = proj.px_to_xy(u, v)
        used_xy.append(xy)
        orders.append({
            "id": f"ORD-{idx:02d}",
            "name": name,
            "xy": xy,
            "draw_pin": False,  # already present on basemap!
            "demand_kg": round(rng.uniform(1.5, 6.5), 1),
            "dist_depot_m": _dist(xy, depot),
        })

    # Candidate points across the visible map (road nodes + regular grid across visible city blocks)
    cands: list[tuple[float, float]] = []
    for xy in road_graph.nodes:
        if proj.in_viewport(xy):
            cands.append(xy)
    for gx in range(300, 1510, 65):
        for gy in range(180, 880, 65):
            xy = proj.px_to_xy(float(gx), float(gy))
            if proj.in_viewport(xy):
                cands.append(xy)

    def _clear(p: tuple[float, float]) -> bool:
        if _dist(p, depot) < 85.0:
            return False
        if any(_point_in_poly(p, z["poly"]) for z in nfzs):
            return False
        if any(_point_in_poly(p, b["poly"]) for b in tall_b):
            return False
        if any(_dist(p, rv["xy"]) < 45.0 for rv in rendezvous):
            return False
        return True

    valid = [p for p in cands if _clear(p)]
    while len(orders) < order_count and valid:
        best_p = max(valid, key=lambda p: min(_dist(p, s) for s in used_xy))
        if min(_dist(best_p, s) for s in used_xy) < 42.0:
            break
        used_xy.append(best_p)
        idx = len(orders) + 1
        orders.append({
            "id": f"ORD-{idx:02d}",
            "name": f"上海配送客户-{idx:02d}",
            "xy": best_p,
            "draw_pin": True,
            "demand_kg": round(rng.uniform(1.5, 7.2), 1),
            "dist_depot_m": _dist(best_p, depot),
        })
        valid = [p for p in valid if _dist(p, best_p) >= 48.0]

    all_xy = [p for r in r_osm for p in r] + used_xy
    bbox = (min(p[0] for p in all_xy), max(p[0] for p in all_xy), min(p[1] for p in all_xy), max(p[1] for p in all_xy))
    return {
        "projector": proj,
        "depot": depot,
        "buildings": b_osm,
        "roads": r_osm,
        "road_graph": road_graph,
        "nfzs": nfzs,
        "rendezvous": rendezvous,
        "orders": orders,
        "bbox": bbox,
    }
