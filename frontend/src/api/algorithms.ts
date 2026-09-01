import client from './client';
import type { ApiResponse, AlgorithmDefinition } from '@/types/index';

const BASE = '/algorithms';

/** 获取注册算法目录（后端注册表，可按类别过滤） */
export function getAlgorithms(category?: string) {
  return client.get<ApiResponse<AlgorithmDefinition[]>>(BASE, {
    params: category ? { category } : undefined,
  });
}

/** 获取算法精确版本详情 */
export function getAlgorithmDetail(category: string, name: string, version: string) {
  return client.get<ApiResponse<AlgorithmDefinition>>(
    `${BASE}/${category}/${name}/versions/${version}`,
  );
}
