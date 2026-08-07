import client from './client';
import type { ApiResponse, DeliveryTask, TaskGenerateRequest } from '@/types/index';

function taskBase(scenarioId: string) {
  return `/scenarios/${scenarioId}/tasks`;
}

/** 获取场景下所有任务 */
export function getTasks(scenarioId: string) {
  return client.get<ApiResponse<DeliveryTask[]>>(taskBase(scenarioId));
}

/** 生成配送任务 */
export function generateTasks(scenarioId: string, data: TaskGenerateRequest) {
  return client.post<ApiResponse<DeliveryTask[]>>(`${taskBase(scenarioId)}/generate`, data);
}
