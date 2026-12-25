# -*- coding: utf-8 -*-
"""Load Shanghai People's Square OSM scenario and prepare 32 delivery orders."""
from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass
from pathlib import Path

REF_LAT = 31.2325
LON_M = 111_320.0 * math.cos(math.radians(REF_LAT))
LAT_M = 110_540.0


@dataclass(frozen=True)
class PointXY:
    x: float
    y: float
    lon: float
    lat: float


def _point_in_poly(x: float, y: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    px, py = poly[-1]
    for cx, cy in poly:
        if (cy > y) != (py > y):
            x_int = (px - cx) * (y - cy) / (py - cy) + cx
            if x < x_int:
                inside = not inside
        px, py = cx, cy
    return inside


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def load_shanghai_scene(json_path: str | Path) -> dict:
    raw = json.loads(Path(json_path).read_text(encoding="utf-8"))
    b_osm = [
        b for b in raw["environment"]["buildings"]
        if (b.get("properties") or {}).get("source") == "openstreetmap"
    ]
    r_osm = [
        r for r in raw["environment"]["roads"]
        if (r.get("properties") or {}).get("source") == "openstreetmap"
    ]
    wh_raw = raw["facilities"]["warehouses"][0]
    origin_lon = float(wh_raw["position"]["lon"])
    origin_lat = float(wh_raw["position"]["lat"])

    def to_xy(pt: dict) -> tuple[float, float]:
        return (
            (float(pt["lon"]) - origin_lon) * LON_M,
            (float(pt["lat"]) - origin_lat) * LAT_M,
        )

    buildings = []
    for b in b_osm:
        pts = [to_xy(p) for p in (b.get("polygon") or [])]
        if len(pts) >= 3:
            buildings.append({
                "name": b.get("name", ""),
                "height_m": float((b.get("properties") or {}).get("height_m") or 10.0),
                "poly": pts,
            })

    roads = []
    for r in r_osm:
        pts = [to_xy(p) for p in (r.get("polygon") or [])]
        if len(pts) >= 2:
            props = r.get("properties") or {}
            roads.append({
                "name": r.get("name", ""),
                "highway": str(props.get("highway") or props.get("class") or "secondary"),
                "pts": pts,
            })

    nfzs = []
    for z in raw["airspace"]["no_fly_zones"]:
        pts = [to_xy(p) for p in (z.get("polygon") or [])]
        if len(pts) >= 3:
            nfzs.append({"name": z.get("name", ""), "poly": pts})

    depot = (0.0, 0.0)
    base_customers = []
    for idx, c in enumerate(raw["facilities"]["customer_points"], start=1):
        xy = to_xy(c["position"])
        base_customers.append({"id": f"C{idx:02d}", "name": c["name"], "xy": xy})

    orders = _build_orders(base_customers, buildings, roads, nfzs, depot, target_count=36)

    all_xy = [p for r in roads for p in r["pts"]] + [p for b in buildings for p in b["poly"]]
    xs = [p[0] for p in all_xy]
    ys = [p[1] for p in all_xy]
    return {
        "origin": (origin_lon, origin_lat),
        "depot": depot,
        "buildings": buildings,
        "roads": roads,
        "nfzs": nfzs,
        "orders": orders,
        "bbox": (min(xs), max(xs), min(ys), max(ys)),
    }


def _is_clear(xy: tuple[float, float], nfzs: list[dict], tall_buildings: list[dict]) -> bool:
    for z in nfzs:
        if _point_in_poly(xy[0], xy[1], z["poly"]):
            return False
    for b in tall_buildings:
        if _point_in_poly(xy[0], xy[1], b["poly"]):
            return False
    return True


def _build_orders(
    base_customers: list[dict],
    buildings: list[dict],
    roads: list[dict],
    nfzs: list[dict],
    depot: tuple[float, float],
    target_count: int = 32,
) -> list[dict]:
    rng = random.Random(202609)
    tall_b = [b for b in buildings if b["height_m"] > 35.0]
    selected: list[tuple[float, float]] = [c["xy"] for c in base_customers]

    # Collect candidate road vertices spanning the whole map (core + east/west corridors)
    candidates: list[tuple[float, float]] = []
    for r in roads:
        pts = r["pts"]
        for i in range(len(pts)):
            candidates.append(pts[i])
            if i + 1 < len(pts):
                mx = 0.5 * (pts[i][0] + pts[i + 1][0])
                my = 0.5 * (pts[i][1] + pts[i + 1][1])
                candidates.append((mx, my))

    # Filter candidates: away from depot (>=75m), below HUD zone, outside NFZs & tall buildings
    valid = [
        p for p in candidates
        if _dist(p, depot) >= 75.0
        and p[1] <= 440.0
        and _is_clear(p, nfzs, tall_b)
        and all(_dist(p, _poly_center(z["poly"])) >= 40.0 for z in nfzs)
    ]

    # Farthest-point sampling guarantees clean, uniform spatial coverage
    # across the core block AND eastern/western arterial roads
    while len(selected) < target_count and valid:
        best_p = max(valid, key=lambda p: min(_dist(p, s) for s in selected))
        min_d = min(_dist(best_p, s) for s in selected)
        if min_d < 38.0:
            break
        selected.append(best_p)
        valid = [p for p in valid if _dist(p, best_p) >= 42.0]

    orders = []
    for idx, xy in enumerate(selected, start=1):
        d_depot = _dist(xy, depot)
        # Farther orders lean slightly lighter for L2 fast drones; closer/mid mix L1 heavy & L2 fast
        if d_depot > 460.0:
            weight = round(rng.uniform(1.2, 3.6), 1)
        elif idx % 2 == 0:
            weight = round(rng.uniform(4.2, 7.6), 1)
        else:
            weight = round(rng.uniform(1.4, 3.8), 1)
        orders.append({
            "id": f"ORD-{idx:02d}",
            "xy": xy,
            "demand_kg": weight,
            "dist_depot_m": d_depot,
            "delivered_at": None,
            "assigned_uav": None,
        })
    return orders


def _poly_center(poly: list[tuple[float, float]]) -> tuple[float, float]:
    return (
        sum(p[0] for p in poly) / len(poly),
        sum(p[1] for p in poly) / len(poly),
    )
