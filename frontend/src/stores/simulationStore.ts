import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  SimulationStatus,
  SimulationSpeed,
  SimulationMetrics,
  SimulationEvent,
  EntitySnapshot,
  WsSimulationStatusMessage,
} from '@/types/index';

export const useSimulationStore = defineStore('simulation', () => {
  // --- State ---
  const status = ref<SimulationStatus>('created');
  const speed = ref<SimulationSpeed>(1);
  const simulationTime = ref<string>('00:00:00');
  const runId = ref<string | null>(null);
  const lastSequence = ref<number>(0);

  const metrics = ref<SimulationMetrics>({
    total_orders: 0,
    completed_orders: 0,
    failed_orders: 0,
    average_delivery_time: 0,
    total_distance: 0,
    vehicle_utilization: 0,
    battery_efficiency: 0,
  });

  const events = ref<SimulationEvent[]>([]);
  const entitySnapshots = ref<Map<string, EntitySnapshot>>(new Map());

  // --- Getters ---
  const isRunning = computed(() => status.value === 'running');
  const isPaused = computed(() => status.value === 'paused');
  const canControl = computed(
    () => status.value === 'running' || status.value === 'paused' || status.value === 'ready',
  );

  // --- Actions ---

  /** 处理 WebSocket simulation_status 消息 */
  function handleWsMessage(msg: WsSimulationStatusMessage) {
    // 序号校验
    if (msg.sequence <= lastSequence.value) return;
    lastSequence.value = msg.sequence;

    runId.value = msg.run_id;
    simulationTime.value = msg.payload.run.simulation_time || '00:00:00';
    status.value = msg.payload.run.status;
    if (msg.payload.run.speed) {
      speed.value = msg.payload.run.speed;
    }

    // 追加事件
    if (msg.payload.event) {
      events.value = [...events.value, msg.payload.event].slice(-500);
    }
  }

  /** 注意：当前后端不推送实时位置/轨迹/指标/错误消息。
   *  页面需通过 GET /simulation-runs/{id}/status 轮询获取指标和实体状态。
   *  entitySnapshots 目前通过轮询更新，不通过 WebSocket。 */
  function updateSnapshots(snapshots: EntitySnapshot[]) {
    const newMap = new Map(entitySnapshots.value);
    for (const snap of snapshots) {
      newMap.set(snap.entity_id, snap);
    }
    entitySnapshots.value = newMap;
  }

  function setRunId(id: string | null) {
    runId.value = id;
  }

  function reset() {
    status.value = 'created';
    speed.value = 1;
    simulationTime.value = '00:00:00';
    runId.value = null;
    lastSequence.value = 0;
    metrics.value = {
      total_orders: 0,
      completed_orders: 0,
      failed_orders: 0,
      average_delivery_time: 0,
      total_distance: 0,
      vehicle_utilization: 0,
      battery_efficiency: 0,
    };
    events.value = [];
    entitySnapshots.value = new Map();
  }

  return {
    // State
    status,
    speed,
    simulationTime,
    runId,
    metrics,
    events,
    entitySnapshots,
    // Getters
    isRunning,
    isPaused,
    canControl,
    // Actions
    handleWsMessage,
    updateSnapshots,
    setRunId,
    reset,
  };
});
