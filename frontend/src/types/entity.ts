import type { GeoCoordinate } from './scenario';

/** 载具类型（后端字段：vehicle_type = uav | ugv） */
export type VehicleType = 'uav' | 'ugv';

/** UAV 子类型 */
export type UAVSubType = 'quadcopter' | 'hexacopter' | 'fixed_wing' | 'vtol';

/** UGV 子类型 */
export type UGVSubType = 'wheeled' | 'tracked' | 'legged';

/** 载具状态 */
export type VehicleStatus =
  | 'idle'
  | 'en_route'
  | 'delivering'
  | 'returning'
  | 'charging'
  | 'maintenance'
  | 'fault';

// ===== v1.1 车辆 =====

/** 车辆扩展属性 */
export interface VehicleProperties {
  /** UAV 当前所在高度层 ID */
  current_layer_id?: string;
  /** UAV 归属起降点 ID */
  home_landing_point_id?: string;
  /** UGV 归属对象 ID */
  home_object_id?: string;
  /** UGV 归属对象类型 */
  home_object_type?: 'warehouses' | 'rendezvous_points';
  /** UAV 巡航高度 */
  cruise_altitude_m?: number;
  /** 保留电量百分比 */
  reserve_battery_percent?: number;
  /** 其他扩展属性 */
  [key: string]: unknown;
}

/** 载具基础信息（v1.1 对齐后端字段） */
export interface Vehicle {
  id: string;
  scenario_id?: string;
  name: string;
  /** 后端字段 vehicle_type: 'uav' | 'ugv' */
  vehicle_type: VehicleType;
  sub_type?: UAVSubType | UGVSubType;
  status: VehicleStatus;
  position?: GeoCoordinate;
  heading?: number;
  /** 速度（m/s），后端字段 speed_mps */
  speed_mps: number;
  /** 电量百分比（0-100），后端字段 battery_percent */
  battery_percent: number;
  /** 载重（kg），后端字段 capacity */
  capacity: number;
  /** 当前载货重量（kg），后端字段 payload_kg */
  payload_kg?: number;
  /** 车辆扩展属性 */
  properties?: VehicleProperties;
  current_task_id?: string;
}

/** 创建车辆请求 */
export interface CreateVehicleRequest {
  name: string;
  vehicle_type: VehicleType;
  capacity: number;
  speed_mps: number;
  position?: GeoCoordinate;
  battery_percent?: number;
  payload_kg?: number;
  properties?: Partial<VehicleProperties>;
}

/** UAV 扩展属性 */
export interface UAV extends Vehicle {
  vehicle_type: 'uav';
  sub_type: UAVSubType;
  /** 最大飞行高度（m） */
  max_altitude_m?: number;
  /** 巡航速度（m/s） */
  cruise_speed_mps?: number;
  /** 最大飞行时间（min） */
  max_flight_time_min?: number;
  /** 抗风等级 1-12 */
  wind_resistance?: number;
}

/** UGV 扩展属性 */
export interface UGV extends Vehicle {
  vehicle_type: 'ugv';
  sub_type: UGVSubType;
  /** 最大爬坡度（度） */
  max_slope_deg?: number;
  /** 离地间隙（mm） */
  ground_clearance_mm?: number;
  /** 防水 */
  water_proof?: boolean;
}

// ===== 订单 =====

/** 订单状态（后端对外映射：内部 delivered → 对外 completed） */
export type OrderStatus =
  | 'pending'
  | 'assigned'
  | 'picking'
  | 'in_transit'
  | 'completed'
  | 'delivered'
  | 'cancelled'
  | 'returned'
  | 'failed';

/** 订单（v1.1 对齐后端字段） */
export interface Order {
  id: string;
  scenario_id?: string;
  /** 客户点 ID（后端字段 customer_object_id） */
  customer_object_id: string;
  /** 需求重量（kg），后端字段 demand */
  demand: number;
  /** 优先级 */
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  status: OrderStatus;
  /** 时间窗开始（ISO 字符串），后端字段 time_window_start */
  time_window_start?: string;
  /** 时间窗结束（ISO 字符串），后端字段 time_window_end */
  time_window_end?: string;
  assigned_vehicle_id?: string;
  estimated_delivery_time?: string;
  actual_delivery_time?: string;
  created_at?: string;
  /** v1.1 订单扩展属性 */
  properties?: OrderProperties;
}

/** v1.1 订单扩展属性 */
export interface OrderProperties {
  /** 分配到的车辆 ID */
  assigned_vehicle_id?: string;
  /** 分配策略评分（秒数） */
  assignment_score_seconds?: number;
  /** 配送模式 */
  delivery_mode?: 'direct' | 'ugv_first' | 'uav_first';
  /** 交接点 ID */
  handoff_point_id?: string;
  /** 仿真完成时间（秒数） */
  completed_at_simulation_time?: number;
  /** 可用时间（仿真秒数后可用） */
  available_at_s?: number;
  /** 截止时间（最晚完成秒数） */
  deadline_s?: number;
}

// ===== v1.1 配送任务 =====

/** 配送任务 */
export interface DeliveryTask {
  id: string;
  scenario_id: string;
  order_id: string;
  /** handoff 类型时为 null */
  vehicle_id: string | null;
  kind: 'pickup' | 'air_delivery' | 'ground_delivery' | 'handoff' | 'return';
  status: 'pending' | 'in_progress' | 'waiting' | 'completed' | 'failed';
  sequence: number;
  predecessor_id: string | null;
  handoff_point_id: string | null;
  cargo_owner_id: string | null;
  properties: Record<string, unknown>;
}

/** 任务生成请求 */
export interface TaskGenerateRequest {
  mode: 'auto' | 'direct' | 'ugv_first' | 'uav_first';
  strategy: 'nearest' | 'minimum_eta';
  handoff_point_id?: string;
  max_tasks_per_vehicle: number;
}
