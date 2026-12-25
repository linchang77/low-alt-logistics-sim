import client from './client';
import type {
  ApiResponse,
  SimulationRun,
  SimulationResult,
  SimulationTickResult,
  RunEventLogPage,
  RunAnalysis,
  Trajectory,
  ReplayState,
  ReplaySnapshot,
  CompareResult,
  ResultArtifact,
  TrafficSafetyConfig,
} from '@/types/index';

const BASE = '/simulation-runs';

/** 创建仿真运行参数（v1.5） */
export interface CreateRunParams {
  random_seed?: number;
  algorithm_config_ids?: string[];
  scenario_version_id?: string;
  step_seconds?: number;
  speed_multiplier?: number;
  max_steps?: number;
  snapshot_interval_steps?: number;
  auto_run?: boolean;
  config?: TrafficSafetyConfig;
}

/** 创建仿真运行 */
export function createRun(scenarioId: string, params: CreateRunParams = {}) {
  return client.post<ApiResponse<SimulationRun>>(`/scenarios/${scenarioId}/simulation-runs`, {
    random_seed: params.random_seed ?? 20260804,
    algorithm_config_ids: params.algorithm_config_ids ?? [],
    step_seconds: params.step_seconds ?? 30,
    speed_multiplier: params.speed_multiplier ?? 1,
    max_steps: params.max_steps ?? 1000,
    snapshot_interval_steps: params.snapshot_interval_steps ?? 5,
    auto_run: params.auto_run ?? true,
    // 后端从 config.max_tasks_per_vehicle 读取每车最大任务数，缺省为 1。
    // 安全配置（traffic_safety_mode 等）不会携带该字段，若不在此补齐，
    // 订单数 > 车辆数时会被判为 FLEET_TASK_CAPACITY_EXCEEDED 导致仿真无法创建。
    config: {
      max_tasks_per_vehicle: params.config?.max_tasks_per_vehicle ?? 4,
      ...(params.config ?? {}),
    },
  });
}

/** 准备（created → ready） */
export function prepareRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/prepare`);
}

/** 启动（ready/paused → running） */
export function startRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/start`);
}

/** 暂停 */
export function pauseRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/pause`);
}

/** 停止（中止：running/paused → stopped） */
export function stopRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/stop`);
}

/**
 * 完成（running/paused → completed）
 * 后端 RUN_TRANSITIONS 支持 complete，语义是「本轮正常跑完」，并会补一条 completion_rate 指标；
 * 注意后端会额外把 simulation_time 加上 config.duration_s（默认 60s）。
 */
export function completeRun(runId: string) {
  return client.post<ApiResponse<null>>(`${BASE}/${runId}/complete`);
}

/** 单步推进（v1.5：/step 无请求体，每调用一次推进一个 tick） */
export function stepRun(runId: string) {
  return client.post<ApiResponse<SimulationTickResult>>(`${BASE}/${runId}/step`);
}

/** 获取运行详情 */
export function getRun(runId: string) {
  return client.get<ApiResponse<SimulationRun>>(`${BASE}/${runId}`);
}

/** 获取运行状态（运行中状态面板） */
export function getRunState(runId: string) {
  return client.get<ApiResponse<Record<string, unknown>>>(`${BASE}/${runId}/state`);
}

/** 获取运行结果（run + events + metrics + analysis） */
export function getRunResult(runId: string) {
  return client.get<ApiResponse<SimulationResult>>(`${BASE}/${runId}/results`);
}

/** 获取运行完整分析（summary / uav / ugv / collaboration / algorithms） */
export function getRunAnalysis(runId: string) {
  return client.get<ApiResponse<RunAnalysis>>(`${BASE}/${runId}/analysis`);
}

/** 获取运行事件日志（支持按事件类型 / 类别 / 实体 / 时间过滤） */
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

/** 获取轨迹（可选 vehicle_id / vehicle_type / from_time / to_time） */
export function getTrajectories(
  runId: string,
  params?: { vehicle_id?: string; vehicle_type?: 'uav' | 'ugv'; from_time?: number; to_time?: number },
) {
  return client.get<ApiResponse<Trajectory[]>>(`${BASE}/${runId}/trajectories`, { params });
}

/** 获取指定时间点的回放状态（拖动/逐步/点击事件统一走这里） */
export function getReplayState(runId: string, simulationTime: number) {
  return client.get<ApiResponse<ReplayState>>(`${BASE}/${runId}/replay/state`, {
    params: { simulation_time: simulationTime },
  });
}

/** 获取快照列表 */
export function getSnapshots(runId: string) {
  return client.get<ApiResponse<ReplaySnapshot[]>>(`${BASE}/${runId}/snapshots`);
}

/** 获取单个快照 */
export function getSnapshot(runId: string, snapshotId: string) {
  return client.get<ApiResponse<ReplayState>>(`${BASE}/${runId}/snapshots/${snapshotId}`);
}

/** 导出结果文件（metrics.csv / config.json / events.csv / trajectories.csv），返回 blob */
export async function exportArtifact(runId: string, artifact: ResultArtifact): Promise<Blob> {
  const res = await client.get(`${BASE}/${runId}/exports/${artifact}`, { responseType: 'blob' });
  return res.data as unknown as Blob;
}

/** 多运行对比（2-20 个不重复 run id） */
export function compareRuns(runIds: string[]) {
  return client.post<ApiResponse<CompareResult>>(`${BASE}/compare`, { run_ids: runIds });
}
