# -*- coding: utf-8 -*-
"""Unified 10-UAV and 10-UAV+5-UGV cooperative simulator on Shanghai OSM scene."""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from uav_planner import LayerAStarPlanner


@dataclass
class Vehicle:
    vid: str
    vtype: str  # "uav" or "ugv"
    layer: str  # "L1", "L2", or "G"
    altitude_m: float
    speed_mps: float
    pos: tuple[float, float]
    heading: float = 0.0
    status: str = "idle"  # idle, moving, service, waiting_handoff, returning
    cooldown_s: float = 0.0
    path: list[tuple[float, float]] = field(default_factory=list)
    cur_trail: list[tuple[float, float]] = field(default_factory=list)
    completed_trails: list[list[tuple[float, float]]] = field(default_factory=list)
    active_task: dict | None = None
    queue: list[dict] = field(default_factory=list)
    sorties: int = 0


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _advance(
    pos: tuple[float, float],
    rem: list[tuple[float, float]],
    budget: float,
) -> tuple[tuple[float, float], list[tuple[float, float]], list[tuple[float, float]]]:
    cur = pos
    pts = list(rem)
    passed: list[tuple[float, float]] = []
    while pts and budget > 1e-6:
        nxt = pts[0]
        d = _dist(cur, nxt)
        if d <= 1e-6:
            pts.pop(0)
            continue
        if d <= budget:
            cur = nxt
            passed.append(cur)
            budget -= d
            pts.pop(0)
        else:
            r = budget / d
            cur = (cur[0] + (nxt[0] - cur[0]) * r, cur[1] + (nxt[1] - cur[1]) * r)
            passed.append(cur)
            budget = 0.0
    return cur, pts, passed


def _build_uav_planners(scene: dict) -> dict[str, LayerAStarPlanner]:
    nfz_polys = [z["poly"] for z in scene["nfzs"]]
    l1_tall = [b["poly"] for b in scene["buildings"] if b["height_m"] > 35.0]
    l2_tall = [b["poly"] for b in scene["buildings"] if b["height_m"] > 65.0]
    return {
        "L1": LayerAStarPlanner(scene["bbox"], nfz_polys + l1_tall, grid_m=15.0, clearance_m=12.0),
        "L2": LayerAStarPlanner(scene["bbox"], nfz_polys + l2_tall, grid_m=15.0, clearance_m=12.0),
    }


def _init_orders_and_fleet(scene: dict, mode: str) -> tuple[list[Vehicle], list[dict], dict]:
    depot = scene["depot"]
    uavs: list[Vehicle] = []
    for i in range(5):
        uavs.append(Vehicle(
            vid=f"上海-UAV-{i + 1:02d}", vtype="uav", layer="L1",
            altitude_m=45.0, speed_mps=12.0, pos=depot, cooldown_s=float(i * 3),
        ))
    for i in range(5):
        uavs.append(Vehicle(
            vid=f"上海-UAV-{i + 6:02d}", vtype="uav", layer="L2",
            altitude_m=75.0, speed_mps=16.5, pos=depot, cooldown_s=float(i * 3 + 1.5),
        ))
    ugvs: list[Vehicle] = []
    if mode == "air_ground":
        for i in range(5):
            ugvs.append(Vehicle(
                vid=f"上海-UGV-{i + 1:02d}", vtype="ugv", layer="G",
                altitude_m=0.0, speed_mps=9.0, pos=depot, cooldown_s=float(i * 2),
            ))

    orders: list[dict] = []
    for idx, o in enumerate(scene["orders"]):
        orders.append({
            **o,
            "idx": idx,
            "mode": "direct_uav",
            "rv_idx": None,
            "ugv_vid": None,
            "uav_vid": None,
            "status": "assigned",      # assigned, in_transit, completed
            "steps": [],               # for UI task list display
            "ready_for_uav": True,
            "handoff_done": False,
            "delivered_at": None,
            "started_at": 0.0,
        })

    rv_ready_time: dict[int, float] = {}
    if mode == "air_ground":
        rvs = scene["rendezvous"]
        rg = scene["road_graph"]
        # Assign 6 roadside orders closest to roads (not too close to depot) as UGV direct
        by_road_snap = sorted(
            range(len(orders)),
            key=lambda i: _dist(orders[i]["xy"], rg.nodes[rg.snap(orders[i]["xy"])]),
        )
        ugv_direct = [i for i in by_road_snap if _dist(orders[i]["xy"], depot) > 130.0][:6]
        rem = [i for i in range(len(orders)) if i not in ugv_direct]
        # Nearest RV for each remaining order; pick 4 per RV (20 cooperative handoff orders!)
        coop_buckets: list[list[int]] = [[] for _ in rvs]
        rem_sorted = sorted(rem, key=lambda i: min(_dist(orders[i]["xy"], rv["xy"]) for rv in rvs))
        for i in rem_sorted:
            rv_order = sorted(range(len(rvs)), key=lambda r: _dist(orders[i]["xy"], rvs[r]["xy"]))
            for r in rv_order:
                if len(coop_buckets[r]) < 4:
                    coop_buckets[r].append(i)
                    orders[i]["mode"] = "coop"
                    orders[i]["rv_idx"] = r
                    orders[i]["ugv_vid"] = ugvs[r].vid
                    orders[i]["ready_for_uav"] = False
                    break
        for oidx in ugv_direct:
            # Assign each roadside direct order to the UGV whose RV is closest!
            u_idx = min(range(len(ugvs)), key=lambda r: _dist(orders[oidx]["xy"], rvs[r]["xy"]))
            orders[oidx]["mode"] = "direct_ugv"
            orders[oidx]["ugv_vid"] = ugvs[u_idx].vid
            orders[oidx]["ready_for_uav"] = False

        # Build each UGV's real road-network itinerary: depot -> RV (wait for handoffs) -> roadside direct -> depot
        for r, ugv in enumerate(ugvs):
            rv = rvs[r]
            ugv.queue.append({"kind": "ugv_to_rv", "rv_idx": r, "target": rv["xy"], "orders": list(coop_buckets[r])})
            for oidx in ugv_direct:
                if orders[oidx]["ugv_vid"] == ugv.vid:
                    snapped = rg.nodes[rg.snap(orders[oidx]["xy"])]
                    ugv.queue.append({"kind": "ugv_direct", "order_idx": oidx, "target": snapped})
            ugv.queue.append({"kind": "ugv_return", "target": depot})

    for o in orders:
        if o["mode"] == "coop":
            o["steps"] = [
                ["取货", o["ugv_vid"], "待执行"],
                ["陆运", o["ugv_vid"], "待执行"],
                ["交接", "待交接", "待执行"],
                ["空运", "待分配", "待执行"],
            ]
        elif o["mode"] == "direct_ugv":
            o["steps"] = [
                ["取货", o["ugv_vid"], "待执行"],
                ["陆运", o["ugv_vid"], "待执行"],
                ["返航", o["ugv_vid"], "待执行"],
            ]
        else:
            o["steps"] = [
                ["取货", "待分配", "待执行"],
                ["空运", "待分配", "待执行"],
                ["返航", "待分配", "待执行"],
            ]

    return uavs + ugvs, orders, {"rv_ready": rv_ready_time}


def _dispatch_ugv(ugv: Vehicle, orders: list[dict], rg, depot: tuple[float, float], t: float) -> None:
    if not ugv.queue:
        ugv.status = "idle"
        return
    task = ugv.queue.pop(0)
    ugv.active_task = task
    path = rg.shortest_path(ugv.pos, task["target"])
    ugv.path = path[1:] if len(path) > 1 else [task["target"]]
    if not ugv.cur_trail:
        ugv.cur_trail = [ugv.pos]
    ugv.status = "returning" if task["kind"] == "ugv_return" else "moving"
    if task["kind"] == "ugv_to_rv":
        for oidx in task["orders"]:
            o = orders[oidx]
            o["status"] = "in_transit"
            o["started_at"] = t
            o["steps"][0][2] = "已完成"
            o["steps"][1][2] = "执行中"
    elif task["kind"] == "ugv_direct":
        o = orders[task["order_idx"]]
        o["status"] = "in_transit"
        o["started_at"] = t
        o["steps"][0][2] = "已完成"
        o["steps"][1][2] = "执行中"


def _dispatch_uav(
    uav: Vehicle,
    orders: list[dict],
    pending_uav: set[int],
    planners: dict[str, LayerAStarPlanner],
    scene: dict,
    t: float,
) -> None:
    # Prioritize cooperative orders whose UGV has arrived (or is near arrival) at RV!
    coop_ready = [i for i in pending_uav if orders[i]["mode"] == "coop" and orders[i]["ready_for_uav"]]
    direct_ready = [i for i in pending_uav if orders[i]["mode"] == "direct_uav"]
    pool = coop_ready if coop_ready else direct_ready
    if not pool:
        return

    planner = planners[uav.layer]
    depot = scene["depot"]
    bias = 22.0 if (uav.sorties % 2 == 0) else -22.0
    # L2 prefers farther orders; L1 prefers closer/heavier orders
    if uav.layer == "L2":
        first = max(pool, key=lambda i: (orders[i]["dist_depot_m"], -i))
    else:
        first = min(pool, key=lambda i: (orders[i]["dist_depot_m"], i))
    pending_uav.remove(first)
    o = orders[first]
    o["uav_vid"] = uav.vid
    o["status"] = "in_transit"

    if o["mode"] == "coop":
        rv = scene["rendezvous"][o["rv_idx"]]
        o["steps"][3][1] = uav.vid
        p_to_rv = planner.plan(depot, rv["xy"], curve_bias_m=bias)
        p_to_cust = planner.plan(rv["xy"], o["xy"], curve_bias_m=bias * 0.6)
        p_ret = planner.plan(o["xy"], depot, curve_bias_m=-bias)
        uav.queue = [
            {"kind": "uav_to_rv", "order_idx": first, "rv_idx": o["rv_idx"], "path": p_to_rv[1:]},
            {"kind": "uav_deliver", "order_idx": first, "path": p_to_cust[1:]},
            {"kind": "uav_return", "order_idx": first, "path": p_ret[1:]},
        ]
    else:
        o["started_at"] = t
        o["steps"][0] = ["取货", uav.vid, "已完成"]
        o["steps"][1] = ["空运", uav.vid, "执行中"]
        o["steps"][2] = ["返航", uav.vid, "待执行"]
        p_out = planner.plan(depot, o["xy"], curve_bias_m=bias)
        # Try chaining a second nearby direct order in multi_uav mode
        second_list = [
            j for j in direct_ready
            if j != first and j in pending_uav and _dist(o["xy"], orders[j]["xy"]) <= 220.0
        ]
        if second_list and len(direct_ready) > 6:
            sec = min(second_list, key=lambda j: _dist(o["xy"], orders[j]["xy"]))
            pending_uav.remove(sec)
            o2 = orders[sec]
            o2["uav_vid"] = uav.vid
            o2["status"] = "in_transit"
            o2["started_at"] = t
            o2["steps"][0] = ["取货", uav.vid, "已完成"]
            o2["steps"][1] = ["空运", uav.vid, "执行中"]
            o2["steps"][2] = ["返航", uav.vid, "待执行"]
            p_mid = planner.plan(o["xy"], o2["xy"], curve_bias_m=bias * 0.5)
            p_ret = planner.plan(o2["xy"], depot, curve_bias_m=-bias)
            uav.queue = [
                {"kind": "uav_deliver", "order_idx": first, "path": p_out[1:]},
                {"kind": "uav_deliver", "order_idx": sec, "path": p_mid[1:]},
                {"kind": "uav_return", "order_idx": sec, "path": p_ret[1:]},
            ]
        else:
            p_ret = planner.plan(o["xy"], depot, curve_bias_m=-bias)
            uav.queue = [
                {"kind": "uav_deliver", "order_idx": first, "path": p_out[1:]},
                {"kind": "uav_return", "order_idx": first, "path": p_ret[1:]},
            ]

    uav.sorties += 1
    uav.cur_trail = [depot]
    first_leg = uav.queue.pop(0)
    uav.active_task = first_leg
    uav.path = list(first_leg["path"])
    uav.status = "moving"


def _make_snapshot(
    t: float, fleet: list[Vehicle], orders: list[dict],
    handoffs_done: int, handoffs_total: int, handoff_pulses: list[dict],
) -> dict:
    uavs = [v for v in fleet if v.vtype == "uav"]
    ugvs = [v for v in fleet if v.vtype == "ugv"]
    active_uav = sum(1 for v in uavs if v.status != "idle")
    active_ugv = sum(1 for v in ugvs if v.status != "idle")
    l1_air = sum(1 for v in uavs if v.layer == "L1" and v.status != "idle")
    l2_air = sum(1 for v in uavs if v.layer == "L2" and v.status != "idle")
    done_list = [o for o in orders if o["delivered_at"] is not None]
    avg_min = (
        sum((o["delivered_at"] - o["started_at"]) for o in done_list) / len(done_list) / 60.0
        if done_list else 0.0
    )
    # Pick top 4 most informative task cards (prioritizing cooperative & active chains)
    ranked = sorted(
        orders,
        key=lambda o: (
            0 if any(s[2] == "等待中" for s in o["steps"]) else
            1 if (o["mode"] == "coop" and o["status"] == "in_transit") else
            2 if o["status"] == "in_transit" else
            3 if (o["mode"] == "coop" and o["status"] == "completed") else
            4 if o["status"] == "completed" else 5,
            -(o["delivered_at"] or 0.0) if o["status"] == "completed" else o["idx"],
        ),
    )[:4]
    task_cards = [
        {
            "id": o["id"],
            "demand_kg": o["demand_kg"],
            "status": o["status"],
            "steps": [list(s) for s in o["steps"]],
        }
        for o in ranked
    ]
    return {
        "t": t,
        "active_uav": active_uav,
        "active_ugv": active_ugv,
        "l1_air": l1_air,
        "l2_air": l2_air,
        "done_orders": len(done_list),
        "total_orders": len(orders),
        "handoffs_done": handoffs_done,
        "handoffs_total": handoffs_total,
        "avg_min": avg_min,
        "conflicts": 0,
        "order_delivered": [o["delivered_at"] for o in orders],
        "handoff_pulses": [dict(p) for p in handoff_pulses if 0.0 <= t - p["t"] <= 10.0],
        "task_cards": task_cards,
        "vehicles": [
            {
                "vid": v.vid, "vtype": v.vtype, "layer": v.layer,
                "alt": v.altitude_m if v.status != "idle" else 0.0,
                "pos": v.pos, "heading": v.heading, "status": v.status,
                "cur_trail": list(v.cur_trail),
                "completed_trails": [list(tr) for tr in v.completed_trails],
            }
            for v in fleet
        ],
    }


def run_frontend_sim(scene: dict, mode: str = "multi_uav", dt: float = 1.0, max_t: float = 600.0) -> dict:
    fleet, orders, _ = _init_orders_and_fleet(scene, mode)
    planners = _build_uav_planners(scene)
    rg = scene["road_graph"]
    depot = scene["depot"]
    pending_uav: set[int] = {o["idx"] for o in orders if o["mode"] in ("direct_uav", "coop")}
    handoffs_total = sum(1 for o in orders if o["mode"] == "coop")
    handoffs_done = 0
    handoff_pulses: list[dict] = []
    snapshots: list[dict] = [_make_snapshot(0.0, fleet, orders, 0, handoffs_total, [])]
    t = 0.0

    while t < max_t:
        t += dt
        for v in fleet:
            if v.status == "idle":
                if v.cooldown_s > 0.0:
                    v.cooldown_s = max(0.0, v.cooldown_s - dt)
                if v.cooldown_s <= 0.0:
                    if v.vtype == "ugv" and v.queue:
                        _dispatch_ugv(v, orders, rg, depot, t)
                    elif v.vtype == "uav" and pending_uav:
                        _dispatch_uav(v, orders, pending_uav, planners, scene, t)

            elif v.status == "waiting_handoff":
                # UGV waits at RV until all its regional handoff orders are picked up by UAVs
                rv_orders = v.active_task["orders"]
                if all(orders[i]["handoff_done"] for i in rv_orders):
                    _dispatch_ugv(v, orders, rg, depot, t)

            elif v.status == "service":
                v.cooldown_s = max(0.0, v.cooldown_s - dt)
                if v.cooldown_s <= 0.0:
                    if v.vtype == "ugv":
                        _dispatch_ugv(v, orders, rg, depot, t)
                    elif v.queue:
                        nxt = v.queue.pop(0)
                        v.active_task = nxt
                        v.path = list(nxt["path"])
                        v.status = "returning" if nxt["kind"] == "uav_return" else "moving"
                        if nxt["kind"] == "uav_return":
                            o = orders[nxt["order_idx"]]
                            if o["mode"] == "direct_uav":
                                o["steps"][2][2] = "执行中"

            elif v.status in ("moving", "returning"):
                budget = v.speed_mps * dt
                nxt_pos, nxt_rem, passed = _advance(v.pos, v.path, budget)
                if passed:
                    v.heading = math.atan2(nxt_pos[1] - v.pos[1], nxt_pos[0] - v.pos[0])
                    v.cur_trail.extend(passed)
                v.pos = nxt_pos
                v.path = nxt_rem

                if not v.path:
                    tk = v.active_task
                    if v.vtype == "ugv":
                        if tk["kind"] == "ugv_to_rv":
                            for oidx in tk["orders"]:
                                orders[oidx]["ready_for_uav"] = True
                                orders[oidx]["steps"][1][2] = "已完成"
                                orders[oidx]["steps"][2][2] = "等待中"
                            v.status = "waiting_handoff"
                        elif tk["kind"] == "ugv_direct":
                            o = orders[tk["order_idx"]]
                            o["delivered_at"] = t
                            o["status"] = "completed"
                            o["steps"][1][2] = "已完成"
                            o["steps"][2][2] = "执行中"
                            v.status = "service"
                            v.cooldown_s = 5.0
                        elif tk["kind"] == "ugv_return":
                            for o in orders:
                                if o["mode"] == "direct_ugv" and o["ugv_vid"] == v.vid:
                                    o["steps"][2][2] = "已完成"
                            if len(v.cur_trail) >= 2:
                                v.completed_trails.append(list(v.cur_trail))
                            v.cur_trail = []
                            v.pos = depot
                            v.status = "idle"
                    else:
                        if tk["kind"] == "uav_to_rv":
                            o = orders[tk["order_idx"]]
                            o["handoff_done"] = True
                            o["steps"][2][2] = "已完成"
                            o["steps"][3][2] = "执行中"
                            handoffs_done += 1
                            handoff_pulses.append({"xy": scene["rendezvous"][tk["rv_idx"]]["xy"], "t": t})
                            v.status = "service"
                            v.cooldown_s = 4.0
                        elif tk["kind"] == "uav_deliver":
                            o = orders[tk["order_idx"]]
                            o["delivered_at"] = t
                            o["status"] = "completed"
                            if o["mode"] == "coop":
                                o["steps"][3][2] = "已完成"
                            else:
                                o["steps"][1][2] = "已完成"
                            v.status = "service"
                            v.cooldown_s = 4.0
                        elif tk["kind"] == "uav_return":
                            o = orders[tk["order_idx"]]
                            if o["mode"] == "direct_uav":
                                o["steps"][2][2] = "已完成"
                            if len(v.cur_trail) >= 2:
                                v.completed_trails.append(list(v.cur_trail))
                            v.cur_trail = []
                            v.pos = depot
                            v.status = "idle"
                            v.cooldown_s = 6.0

        snapshots.append(_make_snapshot(t, fleet, orders, handoffs_done, handoffs_total, handoff_pulses))
        if all(o["delivered_at"] is not None for o in orders) and all(v.status == "idle" and not v.queue for v in fleet):
            break

    return {
        "mode": mode,
        "duration_s": t,
        "total_orders": len(orders),
        "delivered_orders": sum(1 for o in orders if o["delivered_at"] is not None),
        "handoffs_done": handoffs_done,
        "handoffs_total": handoffs_total,
        "snapshots": snapshots,
    }
