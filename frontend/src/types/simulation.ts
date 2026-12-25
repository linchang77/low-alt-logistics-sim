import type { GeoCoordinate } from './scenario';
import type { VehicleStatus, Vehicle, Order, DeliveryTask } from './entity';

/** 仿真运行状态（后端字段，对应 backend/simulation/contracts.py 的 RUN_TRANSITIONS 目标态） */
export type SimulationStatus =
  | 'created'
  | 'ready'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'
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

/** 仿真运行结果（后端 SimulationResult，v1.5 新增内嵌 analysis） */
export interface SimulationResult {
  run: Record<string, unknown>;
  events: SimulationEvent[];
  metrics: RunMetric[];
  analysis?: RunAnalysis;
}

// ===== 运行事件日志 =====

/** 运行事件日志项（后端 RunEventLogItem，v1.5 字段） */
export interface RunEventLogItem {
  id?: string;
  run_id?: string;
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

// ===== v1.5 结果分析与轨迹回放 =====

/** 动态避碰安全模式（v1.5 新增，创建仿真时通过 config.traffic_safety_mode 传入） */
export type TrafficSafetyMode = 'enforce' | 'audit' | 'off';

/** 动态避碰高级参数（不传则后端使用默认值） */
export interface TrafficSafetyConfig {
  traffic_safety_mode?: TrafficSafetyMode;
  /** 每车最大任务数（后端 config 字段，缺省为 1；前端补默认值 4 以免订单数 > 车辆数时判为容量不足） */
  max_tasks_per_vehicle?: number;
  uav_min_separation_m?: number;
  uav_reaction_time_s?: number;
  uav_deceleration_mps2?: number;
  ugv_min_gap_m?: number;
  ugv_reaction_time_s?: number;
  ugv_deceleration_mps2?: number;
  [key: string]: unknown;
}

/** UAV/UGV 聚合指标（analysis.uav / analysis.ugv） */
export interface VehicleAggregate {
  vehicle_count: number;
  total_distance_m: number;
  total_waiting_time_seconds: number;
  total_conflict_count: number;
  total_empty_time_seconds: number;
  total_handoff_count: number;
  average_utilization_rate: number;
  vehicles: Array<{
    vehicle_id?: string;
    name: string;
    vehicle_type: 'uav' | 'ugv';
    distance_m: number;
    waiting_time_seconds: number;
    conflict_count: number;
    empty_time_seconds: number;
    handoff_count: number;
    utilization_rate: number;
    sample_count: number;
  }>;
}

/** 空地协同指标（analysis.collaboration） */
export interface CollaborationAggregate {
  handoff_count: number;
  completed_handoff_count: number;
  total_handoff_waiting_seconds: number;
  average_handoff_waiting_seconds: number;
  average_synchronization_error_seconds: number;
  coordination_completion_rate: number;
}

/** 算法调用统计项（analysis.algorithms[]，主键 category+name+version） */
export interface AlgorithmCallStat {
  category: string;
  name: string;
  version: string;
  call_count: number;
  success_count: number;
  failure_count: number;
  average_duration_ms: number;
  replan_count: number;
}

/** 完整运行分析（GET /analysis 响应，也内嵌于 /results.analysis） */
export interface RunAnalysis {
  summary: {
    order_count: number;
    completed_order_count: number;
    completion_rate: number;
    average_delivery_time_seconds: number;
    total_transport_distance_m: number;
    elapsed_simulation_time_seconds: number;
  };
  uav: VehicleAggregate;
  ugv: VehicleAggregate;
  collaboration: CollaborationAggregate;
  algorithms: AlgorithmCallStat[];
  algorithm_replan_count: number;
}

/** 轨迹采样点 */
export interface TrajectoryPoint {
  step: number;
  simulation_time: number;
  lon: number;
  lat: number;
  altitude_m: number | null;
  status: string;
  battery_percent: number;
  payload_kg: number;
}

/** 单车辆轨迹（GET /trajectories 返回项） */
export interface Trajectory {
  vehicle_id?: string;
  vehicle_type: 'uav' | 'ugv';
  vehicle_name: string;
  points: TrajectoryPoint[];
}

/** 回放状态（GET /replay/state 响应） */
export interface ReplayState {
  requested_time: number;
  resolved_time: number;
  step: number;
  exact: boolean;
  previous_time: number;
  next_time: number;
  state: {
    vehicles: Vehicle[];
    orders: Order[];
    tasks: DeliveryTask[];
    metrics: RunMetric[];
    panel: Record<string, unknown>;
  };
}

/** 快照摘要（GET /snapshots 返回项） */
export interface ReplaySnapshot {
  id: string;
  simulation_time?: number;
  step?: number;
  created_at?: string;
}

/** 对比指标点 */
export interface CompareMetricPoint {
  run_id: string;
  scenario_id: string;
  value: number;
}

/** 多运行对比结果（POST /simulation-runs/compare 响应） */
export interface CompareResult {
  runs: RunAnalysis[];
  metric_series: Record<string, CompareMetricPoint[]>;
}

/** 结果导出产物类型 */
export type ResultArtifact = 'metrics.csv' | 'config.json' | 'events.csv' | 'trajectories.csv';
