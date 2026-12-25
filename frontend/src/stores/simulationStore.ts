import { defineStore } from 'pinia';
import { ref, computed, shallowRef } from 'vue';
import { formatSimulationTime } from '@/utils/format';
import type {
  SimulationStatus,
  SimulationSpeed,
  SimulationMetrics,
  SimulationEvent,
  EntitySnapshot,
  WsSimulationStatusMessage,
  WsSimulationTickMessage,
  RunMetric,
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
  /** 收到的 simulation_tick 次数：调用方用它判断 store 里的实体是否已是运行中的实时数据（而非场景静态数据） */
  const tickCount = ref(0);

  // --- Getters ---
  const isRunning = computed(() => status.value === 'running');
  const isPaused = computed(() => status.value === 'paused');
  const canControl = computed(
    () => status.value === 'running' || status.value === 'paused' || status.value === 'ready',
  );
  const canTick = computed(() => status.value === 'running' && !isTicking.value);

  // --- Actions ---

  /** 处理 WebSocket simulation_status / simulation_tick 消息 */
  function handleWsMessage(msg: WsSimulationStatusMessage | WsSimulationTickMessage) {
    // 序号校验（connected/pong 等无 sequence 的消息不会进入此函数，但做空值保护）
    if (msg.sequence != null) {
      if (msg.sequence <= lastSequence.value) return;
      lastSequence.value = msg.sequence;
    }

    runId.value = msg.run_id;

    if (msg.type === 'simulation_status') {
      simulationTime.value = formatSimulationTime(Number(msg.payload.run.simulation_time ?? 0));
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
    tickCount.value += 1;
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
      const run = payload.run as { status?: SimulationStatus; simulation_time?: string | number };
      if (run.status) status.value = run.status;
      if (run.simulation_time != null) {
        simulationTime.value = formatSimulationTime(Number(run.simulation_time));
      }
    }
  }

  /** 消费后端 simulation_metrics 消息：RunMetric[] → 指标快照（含 layer_occupancy 展开） */
  function handleMetricsMessage(records: RunMetric[]) {
    const next: SimulationMetrics = { ...metrics.value };
    const layerOccupancy: Record<string, number> = {};
    for (const rec of records) {
      if (rec.name.startsWith('layer_occupancy.')) {
        layerOccupancy[rec.name.slice('layer_occupancy.'.length)] = rec.value;
      } else {
        (next as unknown as Record<string, unknown>)[rec.name] = rec.value;
      }
    }
    if (Object.keys(layerOccupancy).length) {
      next.layer_occupancy = layerOccupancy;
    }
    metrics.value = next;
  }

  /** 右侧数据栏指标：优先从实体数组实时推导，后端无对应实体的指标取 metrics 快照 */
  const statusMetrics = computed(() => {
    const vs = vehicles.value;
    const os = orders.value;
    const ts = tasks.value;
    // 实测运行时 payload（WS tick / /step）里订单终态是 'completed'，库里 orders.status 叫 'delivered'：
    // 两个都认，只认其中一个会让「订单完成率 / 已完成」恒为 0
    const done = os.filter((o) => o.status === 'delivered' || o.status === 'completed').length;
    const handoffs = ts.filter((t) => t.kind === 'handoff');
    const handoffDone = handoffs.filter((t) => t.status === 'completed').length;
    return {
      active_uav_count: vs.filter((v) => v.vehicle_type === 'uav' && v.status !== 'idle').length,
      active_ugv_count: vs.filter((v) => v.vehicle_type === 'ugv' && v.status !== 'idle').length,
      total_orders: os.length,
      completed_orders: done,
      completion_rate: os.length ? done / os.length : 0,
      conflict_count: conflicts.value.length,
      handoff_success_rate: handoffs.length ? handoffDone / handoffs.length : undefined,
      delivery_latency_seconds: metrics.value.delivery_latency_seconds,
      layer_occupancy: metrics.value.layer_occupancy,
    };
  });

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
    tickCount.value = 0;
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
    tickCount,
    // Getters
    isRunning,
    isPaused,
    canControl,
    canTick,
    statusMetrics,
    // Actions
    handleWsMessage,
    handleTickPayload,
    handleMetricsMessage,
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
