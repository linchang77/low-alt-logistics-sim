# -*- coding: utf-8 -*-
"""通过后端 REST API 构建复杂测试场景（上海同济地区，空地协同配送）。

- 不直连数据库，走后端 API（后端会自动校验对象、生成 package）。
- 先创建场景 -> 删除模板默认对象 -> 按依赖顺序添加自定义对象/车辆/订单/算法配置 -> 发布。
"""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone

import requests

BASE = "http://119.45.49.80:8000/api/v1"
S = requests.Session()


def call(method: str, path: str, **kwargs) -> dict | list | None:
    url = BASE + path
    resp = S.request(method, url, timeout=30, **kwargs)
    if resp.status_code >= 400:
        print(f"\n[FAIL] {method} {path} -> {resp.status_code}")
        print(resp.text[:800])
        sys.exit(1)
    if resp.status_code == 204 or not resp.content:
        return None
    return resp.json()


def point(lon: float, lat: float, altitude_m: float | None = None) -> dict:
    p = {"lon": lon, "lat": lat}
    if altitude_m is not None:
        p["altitude_m"] = altitude_m
    return p


def add_object(object_type: str, name: str, *, position: dict | None = None,
               polygon: list[dict] | None = None, properties: dict | None = None) -> str:
    body: dict = {"name": name, "properties": properties or {}}
    if position is not None:
        body["position"] = position
    if polygon is not None:
        body["polygon"] = polygon
    obj = call("POST", f"/scenarios/{sid}/objects/{object_type}", json=body)
    return obj["id"]


# ---------- 1. 创建场景 ----------
scenario = call("POST", "/scenarios", json={
    "name": "复杂测试-空地协同配送",
    "template_id": "city",
    "parameters": {"map_range_km": 6, "building_density": 0.6, "airspace_density": 0.5},
})
sid = scenario["id"]
print(f"场景已创建: id={sid}")

# ---------- 2. 删除模板默认对象（北京坐标，与我们无关） ----------
objects = call("GET", f"/scenarios/{sid}/objects")
OBJECT_TYPES = [
    "warehouses", "customers", "landing_points", "no_fly_zones", "height_zones",
    "buildings", "roads", "rendezvous_points", "corridors", "airspace_layers",
    "disturbance_zones", "vertical_channels", "layer_transitions",
]
for ot in OBJECT_TYPES:
    items = objects.get(ot) or []
    if items:
        ids = [o["id"] for o in items]
        call("DELETE", f"/scenarios/{sid}/objects/{ot}", json={"ids": ids})
print("模板默认对象已清空")

# 模板还会生成 2 辆默认车辆（city-UAV-01 / city-UGV-01），一并删除
tmpl_vehicles = call("GET", f"/scenarios/{sid}/vehicles") or []
for v in tmpl_vehicles:
    if (v.get("name") or "").startswith("city-"):
        call("DELETE", f"/scenarios/{sid}/vehicles/{v['id']}")
print("模板默认车辆已清空")

# ---------- 3. 空域层（先建，供走廊/垂直通道/层间过渡引用） ----------
l1_id = add_object("airspace_layers", "L1 城市配送层",
                   polygon=[point(121.4940, 31.2780), point(121.5230, 31.2780),
                            point(121.5230, 31.3040), point(121.4940, 31.3040)],
                   properties={"layer_id": "L1", "lower_m": 30, "upper_m": 60,
                               "direction": "both", "vehicle_types": ["uav"],
                               "capacity": 12, "speed_limit_mps": 15})
l2_id = add_object("airspace_layers", "L2 优先物流层",
                   polygon=[point(121.4940, 31.2780), point(121.5230, 31.2780),
                            point(121.5230, 31.3040), point(121.4940, 31.3040)],
                   properties={"layer_id": "L2", "lower_m": 60, "upper_m": 100,
                               "direction": "eastbound", "vehicle_types": ["uav"],
                               "capacity": 8, "speed_limit_mps": 20})
print(f"空域层: L1={l1_id}, L2={l2_id}")

# ---------- 4. 起降点（供垂直通道/层间过渡引用） ----------
landing_a_id = add_object("landing_points", "同济屋顶起降点A",
                          position=point(121.5060, 31.2840, 42),
                          properties={"capacity": 2, "vehicle_types": ["uav"]})
landing_b_id = add_object("landing_points", "五角场屋顶起降点B",
                          position=point(121.5154, 31.2995, 48),
                          properties={"capacity": 2, "vehicle_types": ["uav"]})
print(f"起降点: A={landing_a_id}, B={landing_b_id}")

# ---------- 5. 空中走廊（引用 L2 层） ----------
add_object("corridors", "同济-五角场空中走廊",
           polygon=[point(121.5060, 31.2840, 70), point(121.5105, 31.2900, 70),
                    point(121.5154, 31.2995, 70)],
           properties={"min_alt_m": 60, "max_alt_m": 100, "layer_ids": [l2_id]})

# ---------- 6. 垂直通道 ----------
add_object("vertical_channels", "同济起降点A垂直通道",
           properties={"landing_point_id": landing_a_id, "layer_ids": [l1_id, l2_id],
                       "safe": True, "cost": 4.0})
add_object("vertical_channels", "五角场起降点B垂直通道",
           properties={"landing_point_id": landing_b_id, "layer_ids": [l1_id, l2_id],
                       "safe": True, "cost": 4.0})

# ---------- 7. 层间过渡（每个起降点 ascent/descent） ----------
for lp_id, label, lp_pos in [
    (landing_a_id, "同济A", point(121.5060, 31.2840, 42)),
    (landing_b_id, "五角场B", point(121.5154, 31.2995, 48)),
]:
    add_object("layer_transitions", f"{label} L1->L2 ascent",
               position=lp_pos,
               properties={"from_layer_id": l1_id, "to_layer_id": l2_id,
                           "node_id": f"{lp_id}-ascent", "cost": 2.0, "safe": True,
                           "vehicle_types": ["uav"]})
    add_object("layer_transitions", f"{label} L2->L1 descent",
               position=lp_pos,
               properties={"from_layer_id": l2_id, "to_layer_id": l1_id,
                           "node_id": f"{lp_id}-descent", "cost": 2.0, "safe": True,
                           "vehicle_types": ["uav"]})

# ---------- 8. 仓库 ----------
wh_central = add_object("warehouses", "同济中心仓",
                        position=point(121.5070, 31.2832),
                        properties={"capacity": 1200, "service_hours": "07:00-22:00"})
wh_forward = add_object("warehouses", "五角场前置仓",
                        position=point(121.5140, 31.2980),
                        properties={"capacity": 800, "service_hours": "08:00-21:00"})

# ---------- 9. 客户 ----------
customers = [
    ("教学楼配送点", point(121.5038, 31.2849), {"demand_profile": "documents", "time_window": "09:00-11:30"}),
    ("员工服务中心", point(121.5100, 31.2805), {"demand_profile": "campus_supplies"}),
    ("四平路社区点", point(121.4965, 31.2815), {"demand_profile": "community_retail"}),
    ("五角场办公楼", point(121.5188, 31.3008), {"demand_profile": "office_supplies"}),
    ("杨浦医院药房", point(121.5205, 31.2915), {"demand_profile": "medical"}),
    ("复兴岛大件点", point(121.5315, 31.2860), {"demand_profile": "large_parcel"}),
]
customer_ids = {}
for name, pos, props in customers:
    customer_ids[name] = add_object("customers", name, position=pos, properties=props)

# ---------- 10. 交接点 ----------
add_object("rendezvous_points", "四平路空地交接点",
           position=point(121.5010, 31.2810),
           properties={"service_capacity": 2, "vehicle_types": ["uav", "ugv"], "delivery_radius_km": 3.0})

# ---------- 11. 道路 ----------
add_object("roads", "四平路物流主干道",
           polygon=[point(121.4955, 31.2800), point(121.5030, 31.2820),
                    point(121.5100, 31.2850), point(121.5180, 31.2930)],
           properties={"class": "primary", "speed_limit_kph": 35})
add_object("roads", "五角场配送支路",
           polygon=[point(121.5100, 31.2850), point(121.5130, 31.2920),
                    point(121.5165, 31.2985), point(121.5205, 31.3010)],
           properties={"class": "secondary", "speed_limit_kph": 30})

# ---------- 12. 建筑 ----------
add_object("buildings", "同济主教学楼",
           polygon=[point(121.5042, 31.2842), point(121.5050, 31.2842),
                    point(121.5050, 31.2850), point(121.5042, 31.2850)],
           properties={"height_m": 36, "type": "education"})
add_object("buildings", "五角场商业体",
           polygon=[point(121.5170, 31.2990), point(121.5190, 31.2990),
                    point(121.5190, 31.3010), point(121.5170, 31.3010)],
           properties={"height_m": 82, "type": "commercial"})
add_object("buildings", "中层写字楼",
           polygon=[point(121.5080, 31.2910), point(121.5090, 31.2910),
                    point(121.5090, 31.2920), point(121.5080, 31.2920)],
           properties={"height_m": 60, "type": "office"})

# ---------- 13. 禁飞区 ----------
add_object("no_fly_zones", "校园核心禁飞区",
           polygon=[point(121.5066, 31.2825), point(121.5083, 31.2825),
                    point(121.5083, 31.2838), point(121.5066, 31.2838)],
           properties={"active": True, "reason": "event_protection"})
add_object("no_fly_zones", "临时活动禁飞区",
           polygon=[point(121.5120, 31.2950), point(121.5140, 31.2950),
                    point(121.5140, 31.2970), point(121.5120, 31.2970)],
           properties={"active": True, "active_window": {"start": "09:00", "end": "18:00"}})

# ---------- 14. 高度区 ----------
add_object("height_zones", "五角场高度限制区",
           polygon=[point(121.5160, 31.2975), point(121.5200, 31.2975),
                    point(121.5200, 31.3015), point(121.5160, 31.3015)],
           properties={"min_height_m": 90, "max_height_m": 120})

# ---------- 15. 扰动区 ----------
add_object("disturbance_zones", "侧风扰动区",
           polygon=[point(121.5220, 31.2860), point(121.5260, 31.2860),
                    point(121.5260, 31.2900), point(121.5220, 31.2900)],
           properties={"severity": "medium", "reason": "crosswind"})

print("对象已全部添加（29 个）")

# ---------- 16. 车辆 ----------
vehicles = [
    ("UAV-C20-01", "uav", 20, 16, point(121.5060, 31.2840, 42), 92, 42, 70, "urban_priority"),
    ("UAV-C10-02", "uav", 10, 14, point(121.5060, 31.2840, 42), 86, 35, 55, "campus_delivery"),
    ("UAV-C10-03", "uav", 10, 14, point(121.5154, 31.2995, 48), 78, 35, 70, "wujiaochang_delivery"),
    ("UGV-M80-01", "ugv", 80, 5, point(121.5070, 31.2832), 96, None, None, "ground_distribution"),
    ("UGV-M50-02", "ugv", 50, 4, point(121.5140, 31.2980), 88, None, None, "handoff_support"),
]
for name, vtype, cap, speed, pos, battery, endurance, cruise, role in vehicles:
    body = {
        "name": name, "vehicle_type": vtype, "capacity": cap, "speed_mps": speed,
        "position": pos, "battery_percent": battery,
        "properties": {"role": role},
    }
    if endurance is not None:
        body["endurance_minutes"] = endurance
    if cruise is not None:
        body["cruise_altitude_m"] = cruise
    call("POST", f"/scenarios/{sid}/vehicles", json=body)
print("车辆已添加（5 辆）")

# ---------- 17. 订单 ----------
now = datetime.now(timezone.utc)
order_specs = [
    ("教学楼配送点", 3.5, 1, "normal", "direct"),
    ("员工服务中心", 6.0, 2, "high", "direct"),
    ("四平路社区点", 8.0, 2, "normal", "ugv_first"),
    ("五角场办公楼", 4.5, 4, "urgent", "direct"),
    ("杨浦医院药房", 2.0, 3, "urgent", "uav_first"),
    ("复兴岛大件点", 16.0, 5, "high", "ugv_first"),
]
for cname, demand, offset, priority, mode in order_specs:
    call("POST", f"/scenarios/{sid}/orders", json={
        "customer_object_id": customer_ids[cname],
        "demand": demand,
        "time_window_start": (now + timedelta(hours=offset)).isoformat(),
        "time_window_end": (now + timedelta(hours=offset + 2)).isoformat(),
        "properties": {"priority": priority, "delivery_mode": mode},
    })
print("订单已添加（6 个）")

# ---------- 18. 算法配置 ----------
algos = [
    ("assignment", "minimum_eta", {"max_tasks_per_vehicle": 2}),
    ("uav_path", "grid_astar", {"grid_size_m": 50, "altitude_m": 70}),
    ("ugv_path", "road_dijkstra", {"weight": "travel_time"}),
    ("coordination", "air_ground_baseline", {"altitude_m": 70, "direct_threshold_m": 3000}),
]
for category, name, params in algos:
    call("POST", f"/scenarios/{sid}/algorithm-configs", json={
        "category": category, "name": name, "version": "1.0.0", "parameters": params, "enabled": True,
    })
print("算法配置已添加（4 个）")

# ---------- 19. 发布 ----------
pub = call("POST", f"/scenarios/{sid}/publish", json={})
print("\n========== 完成 ==========")
print(f"场景 ID: {sid}")
print(f"场景名称: 复杂测试-空地协同配送")
print(f"版本: {pub['version']}  版本ID: {pub['id']}")
print(f"warnings: {pub.get('warnings')}")
print("对象: 29  车辆: 5  订单: 6  算法配置: 4")
