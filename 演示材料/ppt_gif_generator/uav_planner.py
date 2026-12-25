# -*- coding: utf-8 -*-
"""Pure-Python Grid A* UAV obstacle-avoidance path planner with string-pull smoothing."""
from __future__ import annotations

import heapq
import math

SQRT2 = math.sqrt(2.0)


def _orient(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _seg_intersect(
    a: tuple[float, float], b: tuple[float, float],
    c: tuple[float, float], d: tuple[float, float],
) -> bool:
    o1 = _orient(a, b, c)
    o2 = _orient(a, b, d)
    o3 = _orient(c, d, a)
    o4 = _orient(c, d, b)
    if (o1 > 0) != (o2 > 0) and (o3 > 0) != (o4 > 0):
        return True
    return False


def point_in_poly(p: tuple[float, float], poly: list[tuple[float, float]]) -> bool:
    inside = False
    px, py = poly[-1]
    for cx, cy in poly:
        if (cy > p[1]) != (py > p[1]):
            x_int = (px - cx) * (p[1] - cy) / (py - cy) + cx
            if p[0] < x_int:
                inside = not inside
        px, py = cx, cy
    return inside


def _point_seg_dist(
    p: tuple[float, float], a: tuple[float, float], b: tuple[float, float],
) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    denom = dx * dx + dy * dy
    t = 0.0 if denom <= 1e-12 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / denom))
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def seg_hits_poly(
    a: tuple[float, float], b: tuple[float, float],
    poly: list[tuple[float, float]], margin: float = 0.0,
) -> bool:
    if point_in_poly(a, poly) or point_in_poly(b, poly):
        return True
    n = len(poly)
    for i in range(n):
        p1, p2 = poly[i], poly[(i + 1) % n]
        if _seg_intersect(a, b, p1, p2):
            return True
        if margin > 0.0:
            if _point_seg_dist(p1, a, b) < margin:
                return True
    if margin > 0.0:
        for i in range(n):
            p1, p2 = poly[i], poly[(i + 1) % n]
            if _point_seg_dist(a, p1, p2) < margin or _point_seg_dist(b, p1, p2) < margin:
                return True
    return False


def _point_near_poly(p: tuple[float, float], poly: list[tuple[float, float]], margin: float) -> bool:
    if point_in_poly(p, poly):
        return True
    if margin <= 0.0:
        return False
    n = len(poly)
    for i in range(n):
        if _point_seg_dist(p, poly[i], poly[(i + 1) % n]) < margin:
            return True
    return False


class LayerAStarPlanner:
    """Precomputed 2D grid A* planner for one UAV altitude layer."""

    def __init__(
        self,
        bbox: tuple[float, float, float, float],
        obstacles: list[list[tuple[float, float]]],
        grid_m: float = 16.0,
        clearance_m: float = 10.0,
    ) -> None:
        self.obstacles = obstacles
        self.grid_m = grid_m
        self.clearance_m = clearance_m
        pad = grid_m * 4.0
        self.min_x = bbox[0] - pad
        self.min_y = bbox[2] - pad
        self.nx = int((bbox[1] - bbox[0] + 2 * pad) / grid_m) + 2
        self.ny = int((bbox[3] - bbox[2] + 2 * pad) / grid_m) + 2
        self.blocked: set[tuple[int, int]] = set()
        for ix in range(self.nx):
            x = self.min_x + ix * grid_m
            for iy in range(self.ny):
                y = self.min_y + iy * grid_m
                if any(_point_near_poly((x, y), poly, clearance_m) for poly in obstacles):
                    self.blocked.add((ix, iy))

    def _to_xy(self, node: tuple[int, int]) -> tuple[float, float]:
        return (self.min_x + node[0] * self.grid_m, self.min_y + node[1] * self.grid_m)

    def _nearest_free(self, xy: tuple[float, float]) -> tuple[int, int]:
        cx = max(0, min(self.nx - 1, int(round((xy[0] - self.min_x) / self.grid_m))))
        cy = max(0, min(self.ny - 1, int(round((xy[1] - self.min_y) / self.grid_m))))
        if (cx, cy) not in self.blocked:
            return (cx, cy)
        for r in range(1, 8):
            best = None
            for dx in range(-r, r + 1):
                for dy in range(-r, r + 1):
                    cand = (cx + dx, cy + dy)
                    if 0 <= cand[0] < self.nx and 0 <= cand[1] < self.ny and cand not in self.blocked:
                        px, py = self._to_xy(cand)
                        d = math.hypot(px - xy[0], py - xy[1])
                        if best is None or d < best[0]:
                            best = (d, cand)
            if best is not None:
                return best[1]
        return (cx, cy)

    def _seg_clear(self, a: tuple[float, float], b: tuple[float, float], margin: float) -> bool:
        return not any(seg_hits_poly(a, b, poly, margin) for poly in self.obstacles)

    def plan(
        self,
        start: tuple[float, float],
        goal: tuple[float, float],
        curve_bias_m: float = 0.0,
    ) -> list[tuple[float, float]]:
        if math.hypot(goal[0] - start[0], goal[1] - start[1]) <= 1.0:
            return [start, goal]

        # Try gentle curved corridor if direct line is clear (avoids overlapping outbound/return)
        if self._seg_clear(start, goal, self.clearance_m * 0.8):
            if abs(curve_bias_m) > 1.0:
                curved = self._gentle_arc(start, goal, curve_bias_m)
                if all(self._seg_clear(a, b, self.clearance_m * 0.5) for a, b in zip(curved, curved[1:])):
                    return curved
            return [start, goal]

        s_node = self._nearest_free(start)
        g_node = self._nearest_free(goal)
        g_score: dict[tuple[int, int], float] = {s_node: 0.0}
        came: dict[tuple[int, int], tuple[int, int]] = {}
        pq: list[tuple[float, tuple[int, int]]] = [(0.0, s_node)]
        nbrs = [
            (1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
            (1, 1, SQRT2), (1, -1, SQRT2), (-1, 1, SQRT2), (-1, -1, SQRT2),
        ]
        while pq:
            _, cur = heapq.heappop(pq)
            if cur == g_node:
                break
            base_g = g_score[cur]
            for dx, dy, cost in nbrs:
                nxt = (cur[0] + dx, cur[1] + dy)
                if not (0 <= nxt[0] < self.nx and 0 <= nxt[1] < self.ny):
                    continue
                if nxt in self.blocked:
                    continue
                ng = base_g + cost
                if ng < g_score.get(nxt, float("inf")):
                    g_score[nxt] = ng
                    came[nxt] = cur
                    h = math.hypot(g_node[0] - nxt[0], g_node[1] - nxt[1])
                    heapq.heappush(pq, (ng + h, nxt))

        if g_node not in came and g_node != s_node:
            return [start, goal]
        raw_nodes = [g_node]
        while raw_nodes[-1] in came:
            raw_nodes.append(came[raw_nodes[-1]])
        raw_nodes.reverse()
        pts = [start] + [self._to_xy(n) for n in raw_nodes] + [goal]
        pulled = self._string_pull(pts)
        return self._round_corners(pulled)

    def _string_pull(self, pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
        out = [pts[0]]
        i = 0
        while i < len(pts) - 1:
            j = len(pts) - 1
            while j > i + 1:
                if self._seg_clear(pts[i], pts[j], self.clearance_m * 0.65):
                    break
                j -= 1
            out.append(pts[j])
            i = j
        return out

    def _gentle_arc(
        self, a: tuple[float, float], b: tuple[float, float], offset_m: float, steps: int = 8,
    ) -> list[tuple[float, float]]:
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = max(1.0, math.hypot(dx, dy))
        nx, ny = -dy / length, dx / length
        cap = min(abs(offset_m), length * 0.18) * (1.0 if offset_m >= 0 else -1.0)
        ctrl = (0.5 * (a[0] + b[0]) + nx * cap, 0.5 * (a[1] + b[1]) + ny * cap)
        pts = []
        for k in range(steps + 1):
            t = k / steps
            u = 1.0 - t
            pts.append((
                u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0],
                u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1],
            ))
        return pts

    def _round_corners(self, pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
        if len(pts) < 3:
            return pts
        out = [pts[0]]
        for i in range(1, len(pts) - 1):
            p0, p1, p2 = pts[i - 1], pts[i], pts[i + 1]
            d1 = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
            d2 = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
            r = min(22.0, d1 * 0.3, d2 * 0.3)
            if r < 4.0:
                out.append(p1)
                continue
            q0 = (p1[0] - (p1[0] - p0[0]) * r / d1, p1[1] - (p1[1] - p0[1]) * r / d1)
            q2 = (p1[0] + (p2[0] - p1[0]) * r / d2, p1[1] + (p2[1] - p1[1]) * r / d2)
            mid = (0.25 * q0[0] + 0.5 * p1[0] + 0.25 * q2[0], 0.25 * q0[1] + 0.5 * p1[1] + 0.25 * q2[1])
            if self._seg_clear(q0, mid, 2.0) and self._seg_clear(mid, q2, 2.0):
                out.extend([q0, mid, q2])
            else:
                out.append(p1)
        out.append(pts[-1])
        return out
