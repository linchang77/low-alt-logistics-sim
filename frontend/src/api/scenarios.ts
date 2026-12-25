import client from './client';
import type {
  ApiResponse,
  PaginatedResponse,
  ScenarioPackage,
  CreateScenarioRequest,
  UpdateScenarioRequest,
  TemplateInfo,
  TemplatePreview,
  MapObject,
  MapObjectType,
  ObjectsLayerData,
  SnapNode,
  ExampleDataResponse,
  ExampleDataWriteResponse,
  MapMetadata,
  MapImportRequest,
  MapImportResult,
} from '@/types/index';

const BASE = '/scenarios';

// ===== 模板 =====

/** 获取所有模板 */
export function getTemplates() {
  return client.get<ApiResponse<TemplateInfo[]>>(`${BASE}/templates`);
}

/** 模板预览可选参数：密度类后端已支持；center_lon/center_lat 用于把模板重定位到指定中心 */
export interface TemplatePreviewParams {
  building_density?: number;
  order_density?: number;
  airspace_density?: number;
  center_lon?: number;
  center_lat?: number;
}

/**
 * 获取模板预览。
 *
 * 后端已支持 center_lon / center_lat（2026-09-14 上线），传了就以它为中心生成。
 * 五个参数都可以不传，不传则各自退回模板内置默认值；
 * 但 center_lon / center_lat 建议成对传 —— 只传一个时另一个会退回模板内置中心，
 * 位置会混在一起（如上海经度 + 北京纬度）。
 *
 * 注意 `map_range_km` 等其余参数预览接口仍然收不到，改动它们时预览与保存结果会有出入
 * （见 TemplateGenerate.vue 的 scalePreviewToFormRange）。
 */
export function getTemplatePreview(templateId: string, params?: TemplatePreviewParams) {
  return client.get<ApiResponse<TemplatePreview>>(`${BASE}/templates/${templateId}/preview`, {
    params,
  });
}

// ===== 场景 CRUD =====

/** 获取场景列表 */
export function getScenarios(params?: { page?: number; page_size?: number }) {
  return client.get<ApiResponse<PaginatedResponse<ScenarioPackage>>>(BASE, { params });
}

/** 获取单个场景 */
export function getScenario(id: string) {
  return client.get<ApiResponse<ScenarioPackage>>(`${BASE}/${id}`);
}

/** 创建场景（选择模板后调用） */
export function createScenario(data: CreateScenarioRequest) {
  return client.post<ApiResponse<ScenarioPackage>>(BASE, data);
}

/** 更新场景（修改 name 或 parameters，使用 PATCH） */
export function updateScenario(id: string, data: UpdateScenarioRequest) {
  return client.patch<ApiResponse<ScenarioPackage>>(`${BASE}/${id}`, data);
}

/** 删除场景 */
export function deleteScenario(id: string) {
  return client.delete<ApiResponse<null>>(`${BASE}/${id}`);
}

/** 发布场景 */
export function publishScenario(id: string) {
  return client.post<ApiResponse<ScenarioPackage>>(`${BASE}/${id}/publish`);
}

/** 校验场景 */
export function validateScenario(id: string) {
  return client.post<ApiResponse<{ valid: boolean; errors: string[] }>>(`${BASE}/${id}/validate`);
}

/** 重新生成模板对象（修改参数后调用） */
export function regenerateScenario(id: string) {
  return client.post<ApiResponse<ScenarioPackage>>(`${BASE}/${id}/regenerate`);
}

/** 导出场景（下载完整 JSON） */
export function exportScenario(id: string) {
  return client.get<ApiResponse<ScenarioPackage>>(`${BASE}/${id}/export`);
}

// ===== 真实地图（OSM 导入） =====

/** 获取场景的地图元数据（坐标系、导入范围、道路/建筑数量） */
export function getMapMetadata(scenarioId: string) {
  return client.get<ApiResponse<MapMetadata>>(`${BASE}/${scenarioId}/map`);
}

/**
 * OSM 导入的单请求超时（毫秒）。
 *
 * 后端是同步等 Overpass 返回的，其自身超时是 75 秒（settings.map_overpass_timeout_seconds），
 * 而 client 的全局超时只有 30 秒——不覆盖的话必然在前端先断掉，拿不到任何结果。
 * 这里给到 120 秒，留出解析 + 写库的余量。
 */
const OSM_IMPORT_TIMEOUT_MS = 120_000;

/**
 * 导入真实地图（OSM / Overpass）。
 *
 * 语义是**替换**：会先删掉本场景中同类型、且 properties.source === 'openstreetmap' 的旧对象，
 * 再写入新抓取的对象；手工创建的对象保留。
 *
 * 后端要实时请求外部 Overpass 服务，偶发 502（业务码 MAP_SOURCE_UNAVAILABLE），
 * 调用方需要提供重试入口。
 */
export function importOsmMap(scenarioId: string, data: MapImportRequest) {
  return client.post<ApiResponse<MapImportResult>>(`${BASE}/${scenarioId}/map-imports/osm`, data, {
    timeout: OSM_IMPORT_TIMEOUT_MS,
  });
}

// ===== 地图对象 =====

/** 获取场景下全部图层对象 */
export function getObjects(scenarioId: string) {
  return client.get<ApiResponse<ObjectsLayerData>>(`${BASE}/${scenarioId}/objects`);
}

/** 获取场景下某类型对象列表 */
export function getObjectsByType(scenarioId: string, objectType: MapObjectType) {
  return client.get<ApiResponse<MapObject[]>>(`${BASE}/${scenarioId}/objects/${objectType}`);
}

/** 获取单个对象详情 */
export function getObject(scenarioId: string, objectType: MapObjectType, objectId: string) {
  return client.get<ApiResponse<MapObject>>(
    `${BASE}/${scenarioId}/objects/${objectType}/${objectId}`,
  );
}

/** 新增地图对象 */
export function createObject(
  scenarioId: string,
  objectType: MapObjectType,
  data: Record<string, unknown>,
) {
  return client.post<ApiResponse<MapObject>>(
    `${BASE}/${scenarioId}/objects/${objectType}`,
    data,
  );
}

/** 修改地图对象（使用 PATCH） */
export function updateObject(
  scenarioId: string,
  objectType: MapObjectType,
  objectId: string,
  data: Record<string, unknown>,
) {
  return client.patch<ApiResponse<MapObject>>(
    `${BASE}/${scenarioId}/objects/${objectType}/${objectId}`,
    data,
  );
}

/** 删除地图对象（返回 204 No Content） */
export function deleteObject(scenarioId: string, objectType: MapObjectType, objectId: string) {
  return client.delete<null>(`${BASE}/${scenarioId}/objects/${objectType}/${objectId}`);
}

/** 批量删除地图对象 */
export function batchDeleteObjects(
  scenarioId: string,
  objectType: MapObjectType,
  ids: string[],
) {
  return client.delete<ApiResponse<null>>(`${BASE}/${scenarioId}/objects/${objectType}`, {
    data: { ids },
  });
}

// ===== 吸附节点 =====

/** 获取吸附节点（道路和航路坐标点） */
export function getSnapNodes(scenarioId: string) {
  return client.get<ApiResponse<SnapNode[]>>(`${BASE}/${scenarioId}/snap-nodes`);
}

// ===== 示例数据 =====

/** 获取示例数据 */
export function getExampleData() {
  return client.get<ApiResponse<ExampleDataResponse>>('/example-data');
}

/** 写入示例数据到场景 */
export function loadExampleData(scenarioId: string) {
  return client.post<ApiResponse<ExampleDataWriteResponse>>(`${BASE}/${scenarioId}/example-data`);
}
