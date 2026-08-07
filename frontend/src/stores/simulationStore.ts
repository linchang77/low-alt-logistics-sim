import { defineStore } from 'pinia';
import { ref, computed, shallowRef } from 'vue';
import type {
  SimulationStatus,
  SimulationSpeed,
  SimulationMetrics,
  SimulationEvent,
  EntitySnapshot,
  WsSimulationStatusMessage,
  WsSimulationTickMessage,
  Vehicle,
  Order,
  DeliveryTask,
  ConflictInfo,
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

  // --- v1.1 新增状态 ---
  const vehicles = shallowRef<Vehicle[]>([]);
  const orders = shallowRef<Order[]>([]);
  const tasks = shallowRef<DeliveryTask[]>([]);
  const conflicts = ref<ConflictInfo[]>([]);
  const isTicking = ref(false);

  // --- Getters ---
  const isRunning = computed(() => status.value === 'running');
  const isPaused = computed(() => status.value === 'paused');
  const canControl = computed(
    () => status.value === 'running' || status.value === 'paused' || status.value === 'ready',
  );
  const canTick = computed(() => status.value === 'running' && !isTicking.value);

  // --- Actions ---

  /** 处理 WebSocket simulation_status 消息 */
  function handleWsMessage(msg: WsSimulationStatusMessage | WsSimulationTickMessage) {
    // 序号校验
    if (msg.sequence <= lastSequence.value) return;
    lastSequence.value = msg.sequence;

    runId.value = msg.run_id;

    if (msg.type === 'simulation_status') {
      simulationTime.value = msg.payload.run.simulation_time || '00:00:00';
      status.value = msg.payload.run.status;
      if (msg.payload.run.speed) {
        speed.value = msg.payload.run.speed;
      }
      if (msg.payload.event) {
        events.value = [...events.value, msg.payload.event].slice(-500);
      }
    } else if (msg.type === 'simulation_tick') {
      // v1.1: 处理 simulation_tick 增量更新
      handleTickPayload(msg.payload);
    }
  }

  /** 处理 simulation_tick 的 payload（v1.1 新增） */
  function handleTickPayload(payload: WsSimulationTickMessage['payload']) {
    if (payload.vehicles) {
      vehicles.value = payload.vehicles;
    }
    if (payload.orders) {
      orders.value = payload.orders;
    }
    if (payload.tasks) {
      tasks.value = payload.tasks;
    }
    if (payload.conflicts) {
      conflicts.value = payload.conflicts;
    }
    if (payload.run) {
      const run = payload.run as { status?: SimulationStatus; simulation_time?: string };
      if (run.status) status.value = run.status;
      if (run.simulation_time) simulationTime.value = run.simulation_time;
    }
  }

  /** 更新 vehicles 列表 */
  function setVehicles(list: Vehicle[]) {
    vehicles.value = list;
  }

  /** 更新 orders 列表 */
  function setOrders(list: Order[]) {
    orders.value = list;
  }

  /** 更新 tasks 列表 */
  function setTasks(list: DeliveryTask[]) {
    tasks.value = list;
  }

  /** 更新 conflicts */
  function setConflicts(list: ConflictInfo[]) {
    conflicts.value = list;
  }

  /** 设置 tick 锁 */
  function setTicking(v: boolean) {
    isTicking.value = v;
  }

  /** 更新 metrics */
  function setMetrics(m: Partial<SimulationMetrics>) {
    metrics.value = { ...metrics.value, ...m };
  }

  /**
   * 注意：当前后端不推送实时位置/轨迹/指标/错误消息。
   * 页面需通过 GET /simulation-runs/{id}/status 轮询获取指标和实体状态。
   * entitySnapshots 目前通过轮询更新，不通过 WebSocket。
   */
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
    vehicles.value = [];
    orders.value = [];
    tasks.value = [];
    conflicts.value = [];
    isTicking.value = false;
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
    vehicles,
    orders,
    tasks,
    conflicts,
    isTicking,
    // Getters
    isRunning,
    isPaused,
    canControl,
    canTick,
    // Actions
    handleWsMessage,
    handleTickPayload,
    setVehicles,
    setOrders,
    setTasks,
    setConflicts,
    setTicking,
    setMetrics,
    updateSnapshots,
    setRunId,
    reset,
  };
});
