# -*- coding: utf-8 -*-
"""10-UAV multi-wave cooperative delivery simulation on Shanghai OSM scene."""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from uav_planner import LayerAStarPlanner


@dataclass
class UAVState:
    uid: str
    layer: str  # "L1" or "L2"
    altitude_m: float
    speed_mps: float
    capacity_kg: float
    pos: tuple[float, float]
    heading: float = 0.0
    status: str = "idle"  # idle, outbound, service, returning
    cooldown_s: float = 0.0
    legs: list[dict] = field(default_factory=list)
    cur_path: list[tuple[float, float]] = field(default_factory=list)
    cur_trail: list[tuple[float, float]] = field(default_factory=list)
    completed_trails: list[list[tuple[float, float]]] = field(default_factory=list)
    active_order_idx: int | None = None
    distance_m: float = 0.0
    sorties: int = 0


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _advance_along(
    pos: tuple[float, float],
    remaining: list[tuple[float, float]],
    budget_m: float,
) -> tuple[tuple[float, float], list[tuple[float, float]], float, list[tuple[float, float]]]:
    cur = pos
    rem = list(remaining)
    moved = 0.0
    passed: list[tuple[float, float]] = []
    heading = None
    while rem and budget_m > 1e-6:
        nxt = rem[0]
        d = _dist(cur, nxt)
        if d <= 1e-6:
            rem.pop(0)
            continue
        heading = math.atan2(nxt[1] - cur[1], nxt[0] - cur[0])
        if d <= budget_m:
            cur = nxt
            passed.append(cur)
            moved += d
            budget_m -= d
            rem.pop(0)
        else:
            r = budget_m / d
            cur = (cur[0] + (nxt[0] - cur[0]) * r, cur[1] + (nxt[1] - cur[1]) * r)
            passed.append(cur)
            moved += budget_m
            budget_m = 0.0
    return cur, rem, moved, passed


def _build_planners(scene: dict) -> dict[str, LayerAStarPlanner]:
    nfz_polys = [z["poly"] for z in scene["nfzs"]]
    l1_tall = [b["poly"] for b in scene["buildings"] if b["height_m"] > 35.0]
    l2_tall = [b["poly"] for b in scene["buildings"] if b["height_m"] > 65.0]
    return {
        "L1": LayerAStarPlanner(scene["bbox"], nfz_polys + l1_tall, grid_m=15.0, clearance_m=14.0),
        "L2": LayerAStarPlanner(scene["bbox"], nfz_polys + l2_tall, grid_m=15.0, clearance_m=14.0),
    }


def _create_fleet(depot: tuple[float, float]) -> list[UAVState]:
    fleet: list[UAVState] = []
    # 5 Heavy L1 UAVs (45 m layer) + 5 Fast L2 UAVs (75 m layer)
    for i in range(5):
        fleet.append(UAVState(
            uid=f"UAV-L1-{i + 1:02d}",
            layer="L1",
            altitude_m=45.0,
            speed_mps=11.0,
            capacity_kg=8.0,
            pos=depot,
            cooldown_s=float(i * 6),
        ))
    for i in range(5):
        fleet.append(UAVState(
            uid=f"UAV-L2-{i + 1:02d}",
            layer="L2",
            altitude_m=75.0,
            speed_mps=15.5,
            capacity_kg=4.2,
            pos=depot,
            cooldown_s=float(i * 6 + 3),
        ))
    return fleet


def _pick_sortie_orders(uav: UAVState, orders: list[dict], pending_idxs: set[int]) -> list[int]:
    feasible = [i for i in pending_idxs if orders[i]["demand_kg"] <= uav.capacity_kg]
    if not feasible:
        return []
    # L1 prioritizes heavy (>4.2 kg) or mid-range parcels; L2 prioritizes light & distant parcels
    if uav.layer == "L1":
        heavy = [i for i in feasible if orders[i]["demand_kg"] > 4.2]
        pool = heavy if heavy else feasible
        first = min(pool, key=lambda i: (orders[i]["dist_depot_m"], i))
    else:
        # L2 takes farther light orders first so high-speed layer covers wide reach early
        first = max(feasible, key=lambda i: (orders[i]["dist_depot_m"], -i))

    chosen = [first]
    rem_cap = uav.capacity_kg - orders[first]["demand_kg"]
    # Try chaining a second nearby order within remaining payload capacity
    nearby = [
        i for i in feasible
        if i != first
        and orders[i]["demand_kg"] <= rem_cap
        and _dist(orders[first]["xy"], orders[i]["xy"]) <= 270.0
    ]
    if nearby:
        second = min(nearby, key=lambda i: _dist(orders[first]["xy"], orders[i]["xy"]))
        chosen.append(second)
    return chosen


def _assign_sortie(
    uav: UAVState,
    order_idxs: list[int],
    orders: list[dict],
    planner: LayerAStarPlanner,
    depot: tuple[float, float],
) -> None:
    legs: list[dict] = []
    cur = depot
    bias = 28.0 if (uav.sorties % 2 == 0) else -28.0
    for idx in order_idxs:
        orders[idx]["assigned_uav"] = uav.uid
        target = orders[idx]["xy"]
        path = planner.plan(cur, target, curve_bias_m=bias)
        legs.append({"kind": "deliver", "order_idx": idx, "path": path[1:]})
        cur = target
    ret_path = planner.plan(cur, depot, curve_bias_m=-bias)
    legs.append({"kind": "return", "order_idx": None, "path": ret_path[1:]})
    uav.legs = legs
    first_leg = uav.legs.pop(0)
    uav.cur_path = list(first_leg["path"])
    uav.active_order_idx = first_leg["order_idx"]
    uav.cur_trail = [depot]
    uav.status = "outbound"
    uav.sorties += 1


def _snapshot(t: float, fleet: list[UAVState], orders: list[dict], conflicts: int) -> dict:
    return {
        "t": t,
        "conflicts": conflicts,
        "delivered_count": sum(1 for o in orders if o["delivered_at"] is not None),
        "order_states": [o["delivered_at"] for o in orders],
        "uavs": [
            {
                "uid": u.uid,
                "layer": u.layer,
                "pos": u.pos,
                "heading": u.heading,
                "status": u.status,
                "cur_trail": list(u.cur_trail),
                "completed_trails": [list(tr) for tr in u.completed_trails],
            }
            for u in fleet
        ],
    }


def run_multi_uav_simulation(scene: dict, dt: float = 1.0, max_t: float = 900.0) -> dict:
    depot = scene["depot"]
    orders = [dict(o) for o in scene["orders"]]
    planners = _build_planners(scene)
    fleet = _create_fleet(depot)
    pending: set[int] = set(range(len(orders)))
    snapshots: list[dict] = []
    conflicts = 0
    t = 0.0
    snapshots.append(_snapshot(t, fleet, orders, conflicts))

    while t < max_t:
        t += dt
        # 1. Dispatch idle UAVs when ready
        for u in fleet:
            if u.status == "idle":
                if u.cooldown_s > 0.0:
                    u.cooldown_s = max(0.0, u.cooldown_s - dt)
                if u.cooldown_s <= 0.0 and pending:
                    chosen = _pick_sortie_orders(u, orders, pending)
                    if chosen:
                        for idx in chosen:
                            pending.remove(idx)
                        _assign_sortie(u, chosen, orders, planners[u.layer], depot)

        # 2. Advance UAVs with predictive same-layer separation
        for idx_u, u in enumerate(fleet):
            if u.status == "service":
                u.cooldown_s = max(0.0, u.cooldown_s - dt)
                if u.cooldown_s <= 0.0:
                    nxt_leg = u.legs.pop(0)
                    u.cur_path = list(nxt_leg["path"])
                    u.active_order_idx = nxt_leg["order_idx"]
                    u.status = "returning" if nxt_leg["kind"] == "return" else "outbound"
                continue
            if u.status not in ("outbound", "returning"):
                continue

            u_alt = u.altitude_m + (12.0 if u.status == "returning" else 0.0)
            budget = u.speed_mps * dt
            # Priority-based closing-distance conflict avoidance (deadlock-free)
            cand_pos, cand_rem, moved, passed = _advance_along(u.pos, u.cur_path, budget)
            if _dist(cand_pos, depot) > 35.0:
                for factor in (1.0, 0.5, 0.0):
                    tp, tr, tm, tpass = _advance_along(u.pos, u.cur_path, budget * factor)
                    blocked = False
                    for j, o in enumerate(fleet):
                        if j == idx_u or o.status not in ("outbound", "returning"):
                            continue
                        if j > idx_u:
                            continue  # higher-priority UAV keeps right-of-way
                        if _dist(o.pos, depot) <= 35.0:
                            continue
                        o_alt = o.altitude_m + (12.0 if o.status == "returning" else 0.0)
                        d_new = math.hypot(_dist(tp, o.pos), u_alt - o_alt)
                        d_old = math.hypot(_dist(u.pos, o.pos), u_alt - o_alt)
                        if d_new < 22.0 and d_new <= d_old + 0.5:
                            blocked = True
                            break
                    if not blocked or factor == 0.0:
                        cand_pos, cand_rem, moved, passed = tp, tr, tm, tpass
                        break

            if passed:
                u.heading = math.atan2(cand_pos[1] - u.pos[1], cand_pos[0] - u.pos[0])
                u.cur_trail.extend(passed)
            u.pos = cand_pos
            u.cur_path = cand_rem
            u.distance_m += moved

            if not u.cur_path:
                if u.status == "outbound" and u.active_order_idx is not None:
                    orders[u.active_order_idx]["delivered_at"] = t
                    u.active_order_idx = None
                    u.status = "service"
                    u.cooldown_s = 7.0
                elif u.status == "returning":
                    if len(u.cur_trail) >= 2:
                        u.completed_trails.append(list(u.cur_trail))
                    u.cur_trail = []
                    u.pos = depot
                    u.status = "idle"
                    u.cooldown_s = 12.0

        # 3. Verify 3D separation (>12m outside depot takeoff pad)
        airborne = [u for u in fleet if u.status in ("outbound", "returning") and _dist(u.pos, depot) > 45.0]
        for i in range(len(airborne)):
            for j in range(i + 1, len(airborne)):
                a, b = airborne[i], airborne[j]
                a_alt = a.altitude_m + (12.0 if a.status == "returning" else 0.0)
                b_alt = b.altitude_m + (12.0 if b.status == "returning" else 0.0)
                sep3d = math.hypot(_dist(a.pos, b.pos), a_alt - b_alt)
                if sep3d < 12.0:
                    conflicts += 1

        snapshots.append(_snapshot(t, fleet, orders, conflicts))
        if not pending and all(u.status == "idle" for u in fleet):
            break

    return {
        "duration_s": t,
        "total_orders": len(orders),
        "delivered_orders": sum(1 for o in orders if o["delivered_at"] is not None),
        "conflicts": conflicts,
        "fleet_summary": [(u.uid, u.layer, u.sorties, round(u.distance_m, 1)) for u in fleet],
        "snapshots": snapshots,
    }
