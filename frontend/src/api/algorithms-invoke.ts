import client from './client';
import type { ApiResponse, AlgorithmInvocationRequest, AlgorithmInvocationResult } from '@/types/index';

/**
 * 调用算法（仅预览，不落库）
 * 场景数据自动注入，input 只传本次要覆盖的字段（路径算法只传 start/destination）。
 */
export function invokeAlgorithm(scenarioId: string, data: AlgorithmInvocationRequest) {
  return client.post<ApiResponse<AlgorithmInvocationResult>>(
    `/scenarios/${scenarioId}/algorithms/invoke`,
    data,
  );
}
