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
  | 'maintenance';

/** 载具基础信息（后端字段对齐） */
export interface Vehicle {
  id: string;
  name: string;
  /** 后端字段 vehicle_type: 'uav' | 'ugv' */
  vehicle_type: VehicleType;
  sub_type?: UAVSubType | UGVSubType;
  status: VehicleStatus;
  position: GeoCoordinate;
  heading?: number;
  /** 速度（m/s），后端字段 speed_mps */
  speed_mps: number;
  /** 电量百分比（0-100），后端字段 battery_percent */
  battery_percent: number;
  /** 载重（kg），后端字段 capacity */
  capacity: number;
  /** 当前载货重量（kg），后端字段 payload_kg */
  payload_kg?: number;
  current_task_id?: string;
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

/** 订单状态 */
export type OrderStatus =
  | 'pending'
  | 'assigned'
  | 'picking'
  | 'in_transit'
  | 'delivered'
  | 'cancelled'
  | 'returned';

/** 订单（后端字段对齐） */
export interface Order {
  id: string;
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
}
