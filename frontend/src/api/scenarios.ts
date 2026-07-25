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
} from '@/types/index';

const BASE = '/scenarios';

// ===== 模板 =====

/** 获取所有模板 */
export function getTemplates() {
  return client.get<ApiResponse<TemplateInfo[]>>(`${BASE}/templates`);
}

/** 获取模板预览 */
export function getTemplatePreview(templateId: string) {
  return client.get<ApiResponse<TemplatePreview>>(`${BASE}/templates/${templateId}/preview`);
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
