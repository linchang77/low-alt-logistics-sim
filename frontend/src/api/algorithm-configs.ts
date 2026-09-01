import client from './client';
import type { ApiResponse, AlgorithmConfig, AlgorithmInput, AlgorithmUpdate } from '@/types/index';

function configBase(scenarioId: string) {
  return `/scenarios/${scenarioId}/algorithm-configs`;
}

/** 新增场景算法配置 */
export function createAlgorithmConfig(scenarioId: string, data: AlgorithmInput) {
  return client.post<ApiResponse<AlgorithmConfig>>(configBase(scenarioId), data);
}

/** 读取场景下全部算法配置（默认含停用项，enabledOnly 只取启用项） */
export function getAlgorithmConfigs(scenarioId: string, enabledOnly = false) {
  return client.get<ApiResponse<AlgorithmConfig[]>>(configBase(scenarioId), {
    params: { enabled_only: enabledOnly },
  });
}

/** 修改算法配置（启停 / 切版本 / 改参数） */
export function updateAlgorithmConfig(
  scenarioId: string,
  configId: string,
  data: AlgorithmUpdate,
) {
  return client.patch<ApiResponse<AlgorithmConfig>>(
    `${configBase(scenarioId)}/${configId}`,
    data,
  );
}

/** 删除算法配置（返回 204） */
export function deleteAlgorithmConfig(scenarioId: string, configId: string) {
  return client.delete<null>(`${configBase(scenarioId)}/${configId}`);
}
