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
  | 'vertical_channels'
  | 'layer_transitions'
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

/** v1.1 交接点属性 */
export interface RendezvousPointProperties {
  service_capacity?: number;
  vehicle_types?: string[];
  delivery_radius_km?: number;
  endurance_constraint_min?: number;
  /** 系统动态生成的交接点标记 */
  _dynamic_generated?: boolean;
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

// ===== v1.1 新增：空域对象属性 =====

/** 高度层属性 */
export interface AirspaceLayerProperties {
  lower_m: number;
  upper_m: number;
  direction: 'both' | 'northbound' | 'southbound' | 'eastbound' | 'westbound';
  vehicle_types: string[];
  capacity: number;
  speed_limit_mps?: number;
}

/** 垂直通道属性 */
export interface VerticalChannelProperties {
  landing_point_id: string;
  layer_ids: string[];
  safe: boolean;
  cost: number;
}

/** 层间切换属性 */
export interface LayerTransitionProperties {
  from_layer_id: string;
  to_layer_id: string;
  node_id: string;
  cost: number;
  safe: boolean;
  vehicle_types: string[];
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
  vertical_channels: MapObject[];
  layer_transitions: MapObject[];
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
  vertical_channels: boolean;
  layer_transitions: boolean;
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

// ===== 真实地图导入（OSM / Overpass） =====

/** 导入范围（WGS84，单位：度）。字段顺序无关，后端按 west/south/east/north 解析 */
export interface MapBbox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** 可导入的对象类型 */
export type MapImportInclude = 'roads' | 'buildings';

/**
 * 默认道路类型（对应 OSM 的 highway=* 标签）。
 * 与后端 MapImportRequest.road_types 的默认值保持一致。
 */
export const DEFAULT_OSM_ROAD_TYPES = [
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'service',
  'unclassified',
  'living_street',
] as const;

/** 道路类型的中文名（仅用于展示） */
export const OSM_ROAD_TYPE_LABELS: Record<string, string> = {
  motorway: '高速公路',
  trunk: '快速路',
  primary: '主干道',
  secondary: '次干道',
  tertiary: '支路',
  residential: '居住区道路',
  service: '辅路/服务道',
  unclassified: '未分级道路',
  living_street: '生活街区道路',
};

/** POST /scenarios/{id}/map-imports/osm 请求体 */
export interface MapImportRequest {
  bbox: MapBbox;
  include?: MapImportInclude[];
  road_types?: string[];
}

/** 按对象类型统计的数量 */
export type MapImportCounts = Partial<Record<MapImportInclude, number>>;

/**
 * 导入结果。
 *
 * 导入是**替换**语义：同类型且 properties.source === 'openstreetmap' 的旧对象会被删掉再写入，
 * 手工创建的对象保留。所以 `replaced` 非 0 是正常现象，不代表出错。
 */
export interface MapImportResult {
  scenario_id: string;
  provider: string;
  coordinate_system: string;
  bbox: MapBbox;
  /** 本次写入的对象数 */
  imported: MapImportCounts;
  /** 被覆盖掉的旧 OSM 对象数 */
  replaced: MapImportCounts;
  /** 抓取到但未写入的元素数（几何类型不支持等） */
  skipped: number;
  /** 当前场景中 source=openstreetmap 的对象数 */
  object_counts: MapImportCounts;
  /** 当前场景该类型对象总数（含手工创建的对象） */
  scenario_object_counts: MapImportCounts;
}

/** GET /scenarios/{id}/map 返回的地图元数据 */
export interface MapMetadata {
  scenario_id: string;
  /** template = 合成模板，osm = 已导入真实地图 */
  provider: string;
  coordinate_system: string;
  bbox: MapBbox | null;
  center: GeoCoordinate | null;
  default_zoom: number;
  object_counts: MapImportCounts;
  scenario_object_counts: MapImportCounts;
}
