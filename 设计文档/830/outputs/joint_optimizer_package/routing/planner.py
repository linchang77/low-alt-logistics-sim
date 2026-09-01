def routes_for_assignments(env, assignments, altitude_m):
    vehicles = {vehicle["id"]: vehicle for vehicle in env["vehicles"]}
    orders = {order["id"]: order for order in env["orders"]}
    routes = []
    for assignment in assignments:
        vehicle = vehicles[assignment["vehicle_id"]]
        order = orders[assignment["order_id"]]
        destination = env["customer_positions"][order["customer_object_id"]]
        routes.append({
            "order_id": order["id"],
            "vehicle_id": vehicle["id"],
            "task_kind": "air_delivery",
            "points": [
                {**dict(vehicle["position"]), "altitude_m": altitude_m},
                {**dict(destination), "altitude_m": altitude_m},
            ],
        })
    return routes
