import client from './client';
import type { ApiResponse, SimulationCommand, SimulationStatus } from '@/types/index';

const BASE = '/simulation-runs';

// 注意：当前后端没有 step（单步推进）、event injection（事件注入）接口。
// 可用命令: start | pause | resume | stop | reset

/** 创建仿真运行 */
export function createRun(data: {
  scenario_id: string;
  algorithm_ids?: string[];
  parameters?: Record<string, unknown>;
}) {
  return client.post<ApiResponse<{ run_id: string }>>(BASE, data);
}

/** 发送控制命令（start / pause / resume / stop / reset） */
export function sendCommand(runId: string, command: SimulationCommand) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/control`, { command });
}

/** 获取运行状态 */
export function getRunStatus(runId: string) {
  return client.get<
    ApiResponse<{ status: SimulationStatus; simulation_time: string }>
  >(`${BASE}/${runId}/status`);
}

/** 获取运行结果 */
export function getRunResult(runId: string) {
  return client.get<ApiResponse<Record<string, unknown>>>(`${BASE}/${runId}/result`);
}

/** 获取运行列表 */
export function getRuns(params?: { page?: number; page_size?: number }) {
  return client.get<ApiResponse<unknown>>(BASE, { params });
}
