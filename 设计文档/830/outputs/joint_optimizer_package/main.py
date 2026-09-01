from logistics_sdk import BaseAlgorithmModule

from assignment.optimizer import select_assignments
from routing.planner import routes_for_assignments


class JointOptimizer(BaseAlgorithmModule):
    def initialize(self, context):
        self.altitude_m = float(context["parameters"]["altitude_m"])
        self.scheduled_steps = 0

    def schedule_step(self, env, scheduler):
        assignments = select_assignments(env)
        routes = routes_for_assignments(env, assignments, self.altitude_m)
        scheduler.set_assignments(assignments)
        scheduler.set_routes(routes)
        scheduler.record_metric("selected_order_count", len(assignments))
        scheduler.record_metric("scheduled_steps", self.scheduled_steps + 1)
        self.scheduled_steps += 1

    def finalize(self, context):
        print(f"finalized after {self.scheduled_steps} scheduling steps")
