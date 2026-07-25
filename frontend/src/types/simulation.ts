import type { GeoCoordinate } from './scenario';
import type { VehicleStatus } from './entity';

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

/** 仿真控制命令 */
export type SimulationCommand = 'start' | 'pause' | 'resume' | 'stop' | 'reset';
// 注意：后端当前没有 step 和事件注入接口

/** 仿真事件类型 */
export type SimulationEventType =
  | 'order_created'
  | 'order_assigned'
  | 'order_completed'
  | 'vehicle_dispatched'
  | 'vehicle_arrived'
  | 'vehicle_low_battery'
  | 'collision_warning'
  | 'no_fly_zone_violation'
  | 'injected_event';

/** 仿真事件 */
export interface SimulationEvent {
  id: string;
  type: SimulationEventType;
  timestamp: string;
  description: string;
  entity_ids?: string[];
  severity: 'info' | 'warning' | 'error' | 'critical';
  data?: Record<string, unknown>;
}

/** 仿真运行指标 */
export interface SimulationMetrics {
  total_orders: number;
  completed_orders: number;
  failed_orders: number;
  average_delivery_time: number; // 秒
  total_distance: number; // km
  vehicle_utilization: number; // 0-1
  battery_efficiency: number; // km/kWh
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
  sequence: number;
  timestamp: string;
  payload: {
    run: {
      id: string;
      status: SimulationStatus;
      simulation_time?: string;
      speed?: SimulationSpeed;
    };
    event?: SimulationEvent;
  };
}

/** WebSocket 消息联合类型 */
export type WsMessage = WsConnectedMessage | WsSimulationStatusMessage;

// 注意：当前后端 WebSocket 仅推送 simulation_status 消息。
// 不推送实时位置、轨迹、指标或错误消息。
// 前端轮询或页面刷新获取这些数据。
