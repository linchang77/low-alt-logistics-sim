from __future__ import annotations

from collections.abc import Mapping
from heapq import heappop, heappush
from math import hypot

from logistics_sdk import BaseAlgorithmModule


def distance(a, b):
    return hypot((float(a["lon"]) - float(b["lon"])) * 85000, (float(a["lat"]) - float(b["lat"])) * 111000)


def point_key(point):
    return round(float(point["lon"]), 8), round(float(point["lat"]), 8)


def orientation(a, b, c):
    return (b["lon"] - a["lon"]) * (c["lat"] - a["lat"]) - (b["lat"] - a["lat"]) * (c["lon"] - a["lon"])


def on_segment(a, b, c):
    return min(a["lon"], b["lon"]) <= c["lon"] <= max(a["lon"], b["lon"]) and min(a["lat"], b["lat"]) <= c["lat"] <= max(a["lat"], b["lat"])


def segments_cross(a, b, c, d):
    first = orientation(a, b, c)
    second = orientation(a, b, d)
    third = orientation(c, d, a)
    fourth = orientation(c, d, b)
    if first == 0 and on_segment(a, b, c):
        return True
    if second == 0 and on_segment(a, b, d):
        return True
    if third == 0 and on_segment(c, d, a):
        return True
    if fourth == 0 and on_segment(c, d, b):
        return True
    return (first > 0) != (second > 0) and (third > 0) != (fourth > 0)


def segment_hits_polygon(source, target, polygon):
    if len(polygon) < 3:
        return False
    for left, right in zip(polygon, polygon[1:] + polygon[:1]):
        if segments_cross(source, target, left, right):
            return True
    return False


def air_route(source, destination, obstacles, altitude_m):
    start = {"lon": float(source["lon"]), "lat": float(source["lat"]), "altitude_m": float(source.get("altitude_m") or 0)}
    climb = {"lon": start["lon"], "lat": start["lat"], "altitude_m": altitude_m}
    target = {"lon": float(destination["lon"]), "lat": float(destination["lat"]), "altitude_m": altitude_m}
    route = [start, climb, target]
    polygons = [item.get("polygon") or [] for item in obstacles if len(item.get("polygon") or []) >= 3]
    if not any(segment_hits_polygon(a, b, polygon) for a, b in zip(route, route[1:]) for polygon in polygons):
        return route

    # Route around the nearest obstacle bounding-box corners. This is deliberately
    # simple and deterministic; the platform still performs the final legality check.
    for polygon in polygons:
        if not any(segment_hits_polygon(a, b, polygon) for a, b in zip(route, route[1:])):
            continue
        min_lon = min(float(item["lon"]) for item in polygon) - 0.001
        max_lon = max(float(item["lon"]) for item in polygon) + 0.001
        min_lat = min(float(item["lat"]) for item in polygon) - 0.001
        max_lat = max(float(item["lat"]) for item in polygon) + 0.001
        corners = [
            {"lon": min_lon, "lat": min_lat, "altitude_m": altitude_m},
            {"lon": min_lon, "lat": max_lat, "altitude_m": altitude_m},
            {"lon": max_lon, "lat": min_lat, "altitude_m": altitude_m},
            {"lon": max_lon, "lat": max_lat, "altitude_m": altitude_m},
        ]
        route = [start, climb, min(corners, key=lambda item: distance(climb, item)), target]
        break
    return route


def road_route(source, destination, roads):
    start = {"lon": float(source["lon"]), "lat": float(source["lat"])}
    target = {"lon": float(destination["lon"]), "lat": float(destination["lat"])}
    graph = {}
    points = {}

    def add_edge(left, right):
        first, second = point_key(left), point_key(right)
        points[first], points[second] = dict(left), dict(right)
        graph.setdefault(first, []).append((second, distance(left, right)))
        graph.setdefault(second, []).append((first, distance(left, right)))

    for road in roads:
        vertices = road.get("points", []) if isinstance(road, Mapping) else road
        for left, right in zip(vertices, vertices[1:]):
            add_edge(left, right)
    if not points:
        return [start, target]

    start_key, target_key = "__start__", "__target__"
    points[start_key], points[target_key] = start, target
    graph[start_key] = []
    graph[target_key] = []
    nearest_start = min((key for key in points if key not in {start_key, target_key}), key=lambda key: distance(start, points[key]))
    nearest_target = min((key for key in points if key not in {start_key, target_key}), key=lambda key: distance(target, points[key]))
    graph[start_key].append((nearest_start, distance(start, points[nearest_start])))
    graph[nearest_start].append((start_key, distance(start, points[nearest_start])))
    graph[target_key].append((nearest_target, distance(target, points[nearest_target])))
    graph[nearest_target].append((target_key, distance(target, points[nearest_target])))

    costs, previous = {start_key: 0.0}, {}
    queue = [(0.0, start_key)]
    while queue:
        cost, current = heappop(queue)
        if cost != costs.get(current):
            continue
        if current == target_key:
            break
        for neighbour, weight in graph.get(current, []):
            candidate = cost + weight
            if candidate < costs.get(neighbour, float("inf")):
                costs[neighbour] = candidate
                previous[neighbour] = current
                heappush(queue, (candidate, neighbour))
    if target_key not in costs:
        return [start, target]
    path, current = [], target_key
    while current != start_key:
        path.append(points[current])
        current = previous[current]
    path.append(start)
    path.reverse()
    return path


class JointUavUgvOptimizer(BaseAlgorithmModule):
    def initialize(self, context):
        self.altitude_m = float(context["parameters"].get("altitude_m", 60))
        self.mode = str(context["parameters"].get("mode", "uav_first"))
        self.max_orders = int(context["parameters"].get("max_orders_per_step", 10))
        self.calls = 0

    def schedule_step(self, env, scheduler):
        self.calls += 1
        vehicles = [item for item in env["vehicles"] if item.get("status") == "idle" and not item.get("has_active_tasks")]
        uavs = [item for item in vehicles if item.get("vehicle_type") == "uav"]
        ugvs = [item for item in vehicles if item.get("vehicle_type") == "ugv"]
        points = [item for item in env.get("rendezvous_points", []) if item.get("position")]
        pending = [item for item in env["orders"] if item.get("status") == "pending"][: self.max_orders]
        assignments, routes = [], []
        used_uavs, used_ugvs = set(), set()
        for order in pending:
            customer = env["customer_positions"].get(order["customer_object_id"])
            if not customer or not points:
                continue
            candidates = [(uav, ugv) for uav in uavs for ugv in ugvs if uav["id"] not in used_uavs and ugv["id"] not in used_ugvs and float(uav["capacity"]) >= float(order["demand"]) and float(ugv["capacity"]) >= float(order["demand"])]
            if not candidates:
                continue
            uav, ugv = min(candidates, key=lambda pair: distance(pair[0]["position"], customer) + distance(pair[1]["position"], customer))
            handoff = min(points, key=lambda item: distance(item["position"], customer))
            used_uavs.add(uav["id"])
            used_ugvs.add(ugv["id"])
            assignments.append({"order_id": order["id"], "vehicle_id": uav["id"], "ugv_id": ugv["id"], "handoff_point_id": handoff["id"], "mode": self.mode, "score_seconds": 0})
            warehouse = next((item.get("position") for item in env.get("warehouses", []) if item.get("position")), uav["position"])
            if self.mode == "uav_first":
                routes.append({"order_id": order["id"], "vehicle_id": uav["id"], "task_kind": "pickup", "points": air_route(uav["position"], warehouse, env.get("obstacles", []), self.altitude_m)})
                routes.append({"order_id": order["id"], "vehicle_id": uav["id"], "task_kind": "air_delivery", "points": air_route(uav["position"], handoff["position"], env.get("obstacles", []), self.altitude_m)})
                routes.append({"order_id": order["id"], "vehicle_id": ugv["id"], "task_kind": "ground_delivery", "points": road_route(ugv["position"], customer, env.get("roads", []))})
            else:
                routes.append({"order_id": order["id"], "vehicle_id": ugv["id"], "task_kind": "pickup", "points": road_route(ugv["position"], warehouse, env.get("roads", []))})
                routes.append({"order_id": order["id"], "vehicle_id": ugv["id"], "task_kind": "ground_delivery", "points": road_route(ugv["position"], handoff["position"], env.get("roads", []))})
                routes.append({"order_id": order["id"], "vehicle_id": uav["id"], "task_kind": "air_delivery", "points": air_route(uav["position"], customer, env.get("obstacles", []), self.altitude_m)})
        scheduler.set_assignments(assignments)
        scheduler.set_routes(routes)
        scheduler.record_metric("joint_assignments", len(assignments))
        scheduler.record_metric("joint_routes", len(routes))
        scheduler.record_metric("schedule_calls", self.calls)

    def finalize(self, context):
        pass
