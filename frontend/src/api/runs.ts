import client from './client';
import type {
  ApiResponse,
  SimulationStatus,
  SimulationRun,
  SimulationResult,
  SimulationTickResult,
  RunEventLogPage,
} from '@/types/index';

const BASE = '/simulation-runs';

/** 创建仿真运行 */
export function createRun(scenarioId: string, params: {
  random_seed?: number;
  algorithm_config_ids?: string[];
  step_seconds?: number;
  speed_multiplier?: number;
  max_steps?: number;
  snapshot_interval_steps?: number;
  auto_run?: boolean;
  config?: Record<string, unknown>;
} = {}) {
  return client.post<ApiResponse<SimulationRun>>(`/scenarios/${scenarioId}/simulation-runs`, {
    random_seed: params.random_seed ?? 20260804,
    algorithm_config_ids: params.algorithm_config_ids ?? [],
    step_seconds: params.step_seconds ?? 30,
    speed_multiplier: params.speed_multiplier ?? 1,
    max_steps: params.max_steps ?? 1000,
    snapshot_interval_steps: params.snapshot_interval_steps ?? 5,
    auto_run: params.auto_run ?? true,
    config: params.config ?? {
      max_tasks_per_vehicle: 4,
      display_name: 'Simulation Run',
    },
  });
}

/** 准备 */
export function prepareRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/prepare`);
}

/** 启动（也用于继续） */
export function startRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/start`);
}

/** 暂停 */
export function pauseRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/pause`);
}

/** 完成 */
export function completeRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/complete`);
}

/** 单步推进（seconds 范围 1-300） */
export function tickRun(runId: string, seconds: number = 1) {
  return client.post<ApiResponse<SimulationTickResult>>(`${BASE}/${runId}/tick`, { seconds });
}

/** 获取运行状态 */
export function getRunStatus(runId: string) {
  return client.get<
    ApiResponse<{ status: SimulationStatus; simulation_time: string }>
  >(`${BASE}/${runId}/status`);
}

/** 获取运行结果 */
export function getRunResult(runId: string) {
  return client.get<ApiResponse<SimulationResult>>(`${BASE}/${runId}/results`);
}

/** 获取运行事件日志（支持按事件类型 / 实体 ID 过滤） */
export function getEventLog(
  runId: string,
  params?: {
    event_type?: string;
    category?: string;
    entity_id?: string;
    from_time?: number;
    to_time?: number;
    offset?: number;
    limit?: number;
  },
) {
  return client.get<ApiResponse<RunEventLogPage>>(`${BASE}/${runId}/event-log`, { params });
}

/** 获取运行列表 */
export function getRuns(params?: { page?: number; page_size?: number }) {
  return client.get<ApiResponse<unknown>>(BASE, { params });
}
