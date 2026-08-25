"""Teaching example for the user-algorithm uav_path contract.

This is intentionally small. It optimizes the latitude offset of one
midpoint with a tiny genetic search. It is not a production collision planner.
"""

from math import hypot
import random


def distance_m(first, second):
    east_m = (first["lon"] - second["lon"]) * 85000
    north_m = (first["lat"] - second["lat"]) * 111000
    return hypot(east_m, north_m)


def route_for_offset(start, destination, altitude_m, offset_m):
    midpoint = {
        "lon": (start["lon"] + destination["lon"]) / 2,
        "lat": (start["lat"] + destination["lat"]) / 2 + offset_m / 111000,
        "altitude_m": altitude_m,
    }
    return [
        {"lon": start["lon"], "lat": start["lat"], "altitude_m": altitude_m},
        midpoint,
        {"lon": destination["lon"], "lat": destination["lat"], "altitude_m": altitude_m},
    ]


def route_distance(route):
    return sum(distance_m(first, second) for first, second in zip(route, route[1:]))


def midpoint_is_inside_obstacle(route, obstacles):
    midpoint = route[1]
    for obstacle in obstacles:
        polygon = obstacle.get("polygon") or []
        if not polygon:
            continue
        lons = [point["lon"] for point in polygon]
        lats = [point["lat"] for point in polygon]
        if min(lons) <= midpoint["lon"] <= max(lons) and min(lats) <= midpoint["lat"] <= max(lats):
            return True
    return False


def run(input_data, parameters):
    start = input_data["start"]
    destination = input_data["destination"]
    altitude_m = float(input_data.get("altitude_m") or parameters.get("altitude_m", 60))
    max_detour_m = float(parameters.get("detour_m", 100))
    generations = int(parameters.get("generations", 10))
    random_seed = int(parameters.get("random_seed", 7))
    rng = random.Random(random_seed)
    obstacles = input_data.get("obstacles", [])

    # A gene is the north/south offset of the route midpoint.
    population = [-max_detour_m, -max_detour_m / 2, 0, max_detour_m / 2, max_detour_m]

    def fitness(offset_m):
        route = route_for_offset(start, destination, altitude_m, offset_m)
        score = route_distance(route)
        if midpoint_is_inside_obstacle(route, obstacles):
            score += 1_000_000
        return score

    for _ in range(max(1, generations)):
        population.sort(key=fitness)
        elite = population[:2]
        children = []
        while len(elite) + len(children) < 5:
            parent_a, parent_b = rng.choice(elite), rng.choice(elite)
            children.append((parent_a + parent_b) / 2 + rng.uniform(-max_detour_m / 4, max_detour_m / 4))
        population = elite + children

    best_offset = min(population, key=fitness)
    route = route_for_offset(start, destination, altitude_m, best_offset)
    blocked = midpoint_is_inside_obstacle(route, obstacles)
    violations = []
    if blocked:
        violations.append({"code": "DEMO_MIDPOINT_BLOCKED", "message": "the teaching planner only checks its midpoint"})
    return {
        "route": route,
        "distance_m": route_distance(route),
        "planner": "genetic_polyline_demo",
        "safety": {"safe": not blocked, "violations": violations},
    }
