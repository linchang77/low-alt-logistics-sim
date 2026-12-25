# -*- coding: utf-8 -*-
"""Shanghai OSM road graph with intersection splitting & Dijkstra shortest path."""
from __future__ import annotations

import heapq
import math
import numpy as np

REF_LAT = 31.2325
LON_M = 111_320.0 * math.cos(math.radians(REF_LAT))
LAT_M = 110_540.0


def _seg_inter(
    a: tuple[float, float], b: tuple[float, float],
    c: tuple[float, float], d: tuple[float, float],
) -> tuple[float, float] | None:
    dx1, dy1 = b[0] - a[0], b[1] - a[1]
    dx2, dy2 = d[0] - c[0], d[1] - c[1]
    denom = dx1 * dy2 - dy1 * dx2
    if abs(denom) <= 1e-12:
        return None
    ox, oy = c[0] - a[0], c[1] - a[1]
    t = (ox * dy2 - oy * dx2) / denom
    u = (ox * dy1 - oy * dx1) / denom
    if -1e-6 <= t <= 1.0 + 1e-6 and -1e-6 <= u <= 1.0 + 1e-6:
        return (a[0] + t * dx1, a[1] + t * dy1)
    return None


class OsmRoadGraph:
    """Intersection-split undirected Shanghai road graph in local meters (origin=depot)."""

    def __init__(self, roads_xy: list[list[tuple[float, float]]]) -> None:
        raw_segs: list[tuple[tuple[float, float], tuple[float, float]]] = []
        for pts in roads_xy:
            for a, b in zip(pts, pts[1:]):
                if math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5:
                    raw_segs.append((a, b))

        splits: list[list[tuple[float, float]]] = [[a, b] for a, b in raw_segs]
        n = len(raw_segs)
        for i in range(n):
            a, b = raw_segs[i]
            for j in range(i + 1, n):
                c, d = raw_segs[j]
                p = _seg_inter(a, b, c, d)
                if p is not None:
                    splits[i].append(p)
                    splits[j].append(p)

        self.nodes: list[tuple[float, float]] = []
        self.adj: list[list[tuple[int, float]]] = []
        key_map: dict[tuple[int, int], int] = {}

        def get_id(pt: tuple[float, float]) -> int:
            k = (int(round(pt[0] * 2.0)), int(round(pt[1] * 2.0)))  # 0.5m merge snap
            if k not in key_map:
                key_map[k] = len(self.nodes)
                self.nodes.append(pt)
                self.adj.append([])
            return key_map[k]

        for idx, (a, b) in enumerate(raw_segs):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ordered = sorted(
                splits[idx],
                key=lambda p: (p[0] - a[0]) * dx + (p[1] - a[1]) * dy,
            )
            for p1, p2 in zip(ordered, ordered[1:]):
                u, v = get_id(p1), get_id(p2)
                if u != v:
                    w = math.hypot(self.nodes[v][0] - self.nodes[u][0], self.nodes[v][1] - self.nodes[u][1])
                    self.adj[u].append((v, w))
                    self.adj[v].append((u, w))
        self._bridge_close_components(max_gap_m=32.0)

    def _bridge_close_components(self, max_gap_m: float = 32.0) -> None:
        while True:
            comp_id = [-1] * len(self.nodes)
            comps: list[list[int]] = []
            for s in range(len(self.nodes)):
                if comp_id[s] != -1:
                    continue
                cid = len(comps)
                q = [s]
                comp_id[s] = cid
                members = []
                while q:
                    u = q.pop()
                    members.append(u)
                    for v, _ in self.adj[u]:
                        if comp_id[v] == -1:
                            comp_id[v] = cid
                            q.append(v)
                comps.append(members)
            if len(comps) <= 1:
                break
            comps.sort(key=len, reverse=True)
            main_set = comps[0]
            best = None
            for other in comps[1:]:
                for u in other:
                    ux, uy = self.nodes[u]
                    for v in main_set:
                        d = math.hypot(ux - self.nodes[v][0], uy - self.nodes[v][1])
                        if d <= max_gap_m and (best is None or d < best[0]):
                            best = (d, u, v)
            if best is None:
                break
            d, u, v = best
            self.adj[u].append((v, d * 1.15))
            self.adj[v].append((u, d * 1.15))
        # Restrict snap candidates strictly to the largest connected street component
        comp_id = [-1] * len(self.nodes)
        comps: list[list[int]] = []
        for s in range(len(self.nodes)):
            if comp_id[s] != -1:
                continue
            cid = len(comps)
            q = [s]; comp_id[s] = cid; mem = []
            while q:
                u = q.pop(); mem.append(u)
                for v, _ in self.adj[u]:
                    if comp_id[v] == -1:
                        comp_id[v] = cid; q.append(v)
            comps.append(mem)
        comps.sort(key=len, reverse=True)
        self.main_nodes = comps[0]

    def snap(self, xy: tuple[float, float]) -> int:
        return min(
            self.main_nodes,
            key=lambda i: math.hypot(self.nodes[i][0] - xy[0], self.nodes[i][1] - xy[1]),
        )

    def shortest_path(
        self, start: tuple[float, float], goal: tuple[float, float],
    ) -> list[tuple[float, float]]:
        s = self.snap(start)
        g = self.snap(goal)
        if s == g:
            return [self.nodes[s], self.nodes[g]]
        dist = {s: 0.0}
        prev: dict[int, int] = {}
        pq = [(0.0, s)]
        while pq:
            d, u = heapq.heappop(pq)
            if u == g:
                break
            if d > dist.get(u, float("inf")):
                continue
            for v, w in self.adj[u]:
                nd = d + w
                if nd < dist.get(v, float("inf")):
                    dist[v] = nd
                    prev[v] = u
                    heapq.heappush(pq, (nd, v))
        if g not in prev:
            return [self.nodes[s], self.nodes[g]]
        path = [g]
        while path[-1] in prev:
            path.append(prev[path[-1]])
        path.reverse()
        return [self.nodes[i] for i in path]
