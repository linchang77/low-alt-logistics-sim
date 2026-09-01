from math import hypot


def _distance(source, destination):
    return hypot(
        (float(source["lon"]) - float(destination["lon"])) * 85_000,
        (float(source["lat"]) - float(destination["lat"])) * 111_000,
    )


def select_assignments(env):
    pending = [order for order in env["orders"] if order["status"] == "pending"]
    available = [
        vehicle for vehicle in env["vehicles"]
        if vehicle["vehicle_type"] == "uav" and vehicle["status"] == "idle"
    ]
    assignments = []
    used = set()
    for order in pending:
        destination = env["customer_positions"].get(order["customer_object_id"])
        candidates = [
            vehicle for vehicle in available
            if vehicle["id"] not in used
            and float(vehicle["capacity"]) >= float(order["demand"])
            and vehicle.get("position") and destination
        ]
        if not candidates:
            continue
        vehicle = min(candidates, key=lambda item: _distance(item["position"], destination))
        used.add(vehicle["id"])
        assignments.append({
            "order_id": order["id"],
            "vehicle_id": vehicle["id"],
            "mode": "direct",
            "score_seconds": 0,
        })
    return assignments
