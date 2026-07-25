import client from './client';
import type {
  ApiResponse,
  ImportPreviewResponse,
  ImportConfirmResponse,
} from '@/types/index';

const BASE = '/imports';

/**
 * 导入预览（上传文件 → 校验）
 * @param file - CSV 或 JSON 文件
 * @param importKind - objects | orders | vehicles | scenario_package
 * @param scenarioId - 目标场景编号（scenario_package 可不填）
 * @param extraFields - 额外字段（如 coordinate_system, reference_lon, reference_lat）
 */
export function previewImport(
  file: File,
  importKind: string,
  scenarioId?: string,
  extraFields?: Record<string, string>,
) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('import_kind', importKind);
  if (scenarioId) {
    formData.append('scenario_id', scenarioId);
  }
  if (extraFields) {
    for (const [key, value] of Object.entries(extraFields)) {
      formData.append(key, value);
    }
  }

  // 不手动设置 Content-Type，浏览器自动补齐 multipart/form-data + boundary
  return client.post<ApiResponse<ImportPreviewResponse>>(`${BASE}/preview`, formData, {
    headers: { 'Content-Type': undefined },
  });
}

/** 确认导入 */
export function confirmImport(previewId: string) {
  return client.post<ApiResponse<ImportConfirmResponse>>(`${BASE}/${previewId}/confirm`);
}
