import type { GeoCoordinate } from './scenario';
import type { VehicleStatus, Vehicle, Order, DeliveryTask } from './entity';

/** 仿真运行状态（后端字段） */
export type SimulationStatus =
  | 'created'
  | 'ready'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

/** 仿真倍速 */
export type SimulationSpeed = 0.5 | 1 | 2 | 5 | 10;

/** 仿真控制命令（v1.1 扩展：新增 prepare、complete） */
export type SimulationCommand = 'prepare' | 'start' | 'pause' | 'resume' | 'stop' | 'reset' | 'complete';

/** 仿真事件类型（v1.1 扩展） */
export type SimulationEventType =
  | 'order_created'
  | 'order_assigned'
  | 'order_completed'
  | 'vehicle_dispatched'
  | 'vehicle_arrived'
  | 'vehicle_low_battery'
  | 'collision_warning'
  | 'no_fly_zone_violation'
  | 'injected_event'
  // v1.1 新增
  | 'safety.conflict'
  | 'safety.violation'
  | 'airspace.capacity_alert'
  | 'airspace.vertical_channel_denied'
  | 'airspace.layer_transition'
  | 'handoff.waiting'
  | 'handoff.queued'
  | 'handoff.completed'
  | 'handoff.failed'
  | 'route.planned'
  | 'route.replan_waiting'
  | 'task.rescheduled';

/** 仿真事件 */
export interface SimulationEvent {
  id: string;
  type: SimulationEventType;
  timestamp: string;
  description: string;
  simulation_time?: string;
  entity_ids?: string[];
  severity: 'info' | 'warning' | 'error' | 'critical';
  data?: Record<string, unknown>;
  payload?: Record<string, unknown>;
}

// ===== v1.1 路线预检 =====

/** 路线预检请求 */
export interface RouteValidateRequest {
  points: GeoCoordinate[];
  vehicle_type?: 'uav' | 'ugv';
  layer_ids?: string[];
  departure_landing_point_id?: string;
  speed_mps?: number;
}

/** 路线违规 */
export interface RouteViolation {
  code: string;
  object_id?: string;
  message: string;
  point_index?: number;
}

/** 路线预检响应 */
export interface RouteValidateResponse {
  safe: boolean;
  violations: RouteViolation[];
}

// ===== v1.1 冲突检测 =====

/** 冲突信息 */
export interface ConflictInfo {
  code: string;
  vehicle_ids: string[];
  message: string;
}

// ===== 仿真运行指标（v1.1 扩展） =====

/** 仿真运行指标 */
export interface SimulationMetrics {
  total_orders: number;
  completed_orders: number;
  failed_orders: number;
  average_delivery_time: number;
  total_distance: number;
  vehicle_utilization: number;
  battery_efficiency: number;
  // v1.1 新增
  completion_rate?: number;
  conflict_count?: number;
  active_uav_count?: number;
  active_ugv_count?: number;
  layer_occupancy?: Record<string, number>;
  delivery_latency_seconds?: number;
  handoff_success_rate?: number;
  handoff_waiting_seconds?: number;
  uav_utilization?: number;
  ugv_utilization?: number;
}

// ===== v1.1 仿真运行 =====

/** 仿真运行（后端 SimulationRun，含 config.source_id_maps 用于实体 ID 映射） */
export interface SimulationRun {
  id: string;
  scenario_id: string;
  status: string;
  simulation_time: number;
  random_seed: number | null;
  config: Record<string, unknown>;
  step: number;
  step_seconds: number;
  speed_multiplier: number;
  max_steps: number;
  created_at: string;
}

// ===== v1.1 仿真运行结果 =====

/** 单步 tick 响应（后端 SimulationTickResult） */
export interface SimulationTickResult {
  run: Record<string, unknown>;
  vehicles: Vehicle[];
  orders: Order[];
  tasks: DeliveryTask[];
  conflicts: ConflictInfo[];
}

/** 后端指标记录（RunMetric） */
export interface RunMetric {
  id: string;
  run_id: string;
  simulation_time: number;
  name: string;
  value: number;
}

/** 仿真运行结果（后端 SimulationResult） */
export interface SimulationResult {
  run: Record<string, unknown>;
  events: SimulationEvent[];
  metrics: RunMetric[];
}

// ===== 运行事件日志 =====

/** 运行事件日志项（后端 RunEventLogItem） */
export interface RunEventLogItem {
  id: string;
  run_id: string;
  sequence: number;
  event_type: string;
  simulation_time: number;
  payload: Record<string, unknown>;
  category: string;
  entity_ids: string[];
}

/** 运行事件日志分页（后端 RunEventLogPage） */
export interface RunEventLogPage {
  total: number;
  offset: number;
  limit: number;
  items: RunEventLogItem[];
}

/** 实体位置快照 */
export interface EntitySnapshot {
  entity_id: string;
  position: GeoCoordinate;
  heading: number;
  speed_mps: number;
  status: VehicleStatus;
  battery_percent: number;
  timestamp: string;
}

// ===== WebSocket 消息类型（v1.1 扩展） =====

/** WebSocket 连接成功消息 */
export interface WsConnectedMessage {
  type: 'connected';
  run_id: string;
  timestamp: string;
  payload?: unknown;
}

/** WebSocket 运行状态消息 */
export interface WsSimulationStatusMessage {
  type: 'simulation_status';
  run_id: string;
  sequence: number | null;
  timestamp: string;
  payload: {
    run: {
      id: string;
      status: SimulationStatus;
      simulation_time?: string | number;
      speed?: SimulationSpeed;
    };
    event?: SimulationEvent;
  };
}

/** WebSocket simulation_tick 消息（v1.1 新增） */
export interface WsSimulationTickMessage {
  type: 'simulation_tick';
  run_id: string;
  sequence: number | null;
  timestamp: string;
  payload: {
    run: Record<string, unknown>;
    vehicles: Vehicle[];
    orders: Order[];
    tasks: DeliveryTask[];
    conflicts: ConflictInfo[];
    changes: Record<string, unknown>;
  };
}

/** WebSocket simulation_metrics 消息（后端每次 tick 后广播指标数组） */
export interface WsSimulationMetricsMessage {
  type: 'simulation_metrics';
  run_id: string;
  sequence: number | null;
  timestamp: string;
  payload: {
    metrics: RunMetric[];
  };
}

/** WebSocket 消息联合类型 */
export type WsMessage =
  | WsConnectedMessage
  | WsSimulationStatusMessage
  | WsSimulationTickMessage
  | WsSimulationMetricsMessage;
