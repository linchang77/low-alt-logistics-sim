/** 场景模板类型 */
export type ScenarioTemplateType = 'city' | 'cbd' | 'suburb' | 'rural';

/** 地图对象类型（后端路径中的复数形式） */
export type MapObjectType =
  | 'warehouses'
  | 'customers'
  | 'landing_points'
  | 'no_fly_zones'
  | 'height_zones'
  | 'buildings'
  | 'roads'
  | 'rendezvous_points'
  | 'corridors'
  | 'airspace_layers'
  | 'disturbance_zones';

/** 地理坐标（与后端字段一致：lon / lat / altitude_m） */
export interface GeoCoordinate {
  /** 经度，范围 -180~180 */
  lon: number;
  /** 纬度，范围 -90~90 */
  lat: number;
  /** 海拔 / 飞行高度（米），可不填 */
  altitude_m?: number;
}

// ===== 地图对象（与后端 POST/PATCH body 结构对齐） =====

/** 点对象共用的 properties */
export interface WarehouseProperties {
  capacity?: number;
}

export interface CustomerProperties {
  code?: string;
  default_demand?: number;
}

export interface LandingPointProperties {
  capacity?: number;
  vehicle_types?: string[];
}

export interface RendezvousPointProperties {
  capacity?: number;
}

/** 面对象共用的 properties */
export interface NoFlyZoneProperties {
  radius_m?: number; // 圆形禁飞区
  active_window?: {
    start: string; // ISO 8601
    end: string;
  };
}

export interface HeightZoneProperties {
  min_height_m?: number;
  max_height_m?: number;
}

export interface BuildingProperties {
  height_m?: number;
  type?: string;
}

export interface RoadProperties {
  width_m?: number;
  one_way?: boolean;
}

export interface CorridorProperties {
  direction?: 'bidirectional' | 'one_way';
  altitude_range?: { min_m: number; max_m: number };
}

export interface AirspaceLayerProperties {
  min_altitude_m?: number;
  max_altitude_m?: number;
  allowed_vehicle_types?: string[];
}

export interface DisturbanceZoneProperties {
  type?: string; // weather / communication / etc.
  active_window?: { start: string; end: string };
}

/** 地图对象响应（后端 GET 返回） */
export interface MapObject {
  id: string;
  name: string;
  object_type: MapObjectType;
  position?: GeoCoordinate;
  polygon?: GeoCoordinate[];
  properties: Record<string, unknown>;
}

/** 所有图层对象集合（GET /objects 响应） */
export interface ObjectsLayerData {
  warehouses: MapObject[];
  customers: MapObject[];
  landing_points: MapObject[];
  no_fly_zones: MapObject[];
  height_zones: MapObject[];
  buildings: MapObject[];
  roads: MapObject[];
  rendezvous_points: MapObject[];
  corridors: MapObject[];
  airspace_layers: MapObject[];
  disturbance_zones: MapObject[];
}

/** 场景图层状态 */
export interface LayerState {
  warehouses: boolean;
  customers: boolean;
  landing_points: boolean;
  no_fly_zones: boolean;
  height_zones: boolean;
  buildings: boolean;
  roads: boolean;
  rendezvous_points: boolean;
  corridors: boolean;
  airspace_layers: boolean;
  disturbance_zones: boolean;
  trajectories: boolean;
}

// ===== 模板 & 场景 =====

/** 模板定义（与后端 GET /templates 返回一致） */
export interface TemplateInfo {
  id: ScenarioTemplateType;
  name: string;
  status: 'ready' | 'draft';
  preview_url: string;
  parameters: Record<string, number>;
}

/** 模板预览响应（与后端 GET /templates/{id}/preview 返回一致） */
export interface TemplatePreview {
  id: string;
  name: string;
  coordinate_system: string;
  warehouses?: MapObject[];
  customers?: MapObject[];
  landing_points?: MapObject[];
  no_fly_zones?: MapObject[];
  [key: string]: unknown;
}

/** 场景包（后端返回的核心结构） */
export interface ScenarioPackage {
  id: string;
  name: string;
  template_id?: ScenarioTemplateType;
  parameters?: Record<string, number>;
  status: 'draft' | 'published' | 'archived';
  /** 场景版本号，发布后自增 */
  version?: number;
}

/** 创建/保存场景的请求 body */
export interface CreateScenarioRequest {
  name: string;
  template_id?: ScenarioTemplateType;
  parameters?: Record<string, number>;
}

/** 更新场景请求 */
export interface UpdateScenarioRequest {
  name?: string;
  parameters?: Record<string, number>;
}

// ===== 吸附节点 =====

export interface SnapNode {
  id: string;
  position: GeoCoordinate;
  type: string; // road / corridor
}

// ===== 示例数据 =====

export interface ExampleDataResponse {
  scenario: Record<string, unknown>;
  vehicle: Record<string, unknown>;
  algorithm: Record<string, unknown>;
}

export interface ExampleDataWriteResponse {
  vehicle_id: string;
  order_id: string;
  algorithm_config_id: string;
}
