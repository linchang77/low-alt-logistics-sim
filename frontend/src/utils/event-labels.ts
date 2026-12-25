/**
 * 运行事件日志的中文标签与实体名解析
 *
 * 背景：每次仿真都会把场景克隆成一份 working 场景（见后端 clone_scenario_for_run），
 * 对象/车辆/订单/任务全部换新 UUID，事件里记的就是这些运行时 id。
 * run.config.source_id_maps = { objects|vehicles|orders|tasks: { 源 id: 运行时 id } }
 * 是两者之间唯一的桥。所以标签表要同时按「源 id」和「运行时 id」两个键登记，
 * 否则事件日志里的实体只能显示成 8 位短 id（用户看不出任何含义）。
 */

/** 运行 config.source_id_maps：源 id → 运行时 id */
export interface SourceIdMaps {
  objects?: Record<string, string>;
  vehicles?: Record<string, string>;
  orders?: Record<string, string>;
  tasks?: Record<string, string>;
}

export interface EntityLabelInput {
  /** 场景对象：类型名 → 对象数组（getObjects 的返回） */
  objects?: Record<string, { id: string; name?: string }[] | undefined> | null;
  vehicles?: { id: string; name?: string; vehicle_type?: string }[] | null;
  orders?: { id: string; demand?: number; customer_object_id?: string }[] | null;
  tasks?: { id: string; kind?: string }[] | null;
  sourceIdMaps?: SourceIdMaps | null;
}

/** 场景对象类型 → 中文标签 */
export const OBJECT_TYPE_LABELS: Record<string, string> = {
  warehouses: '仓库',
  customers: '客户点',
  landing_points: '起降点',
  no_fly_zones: '禁飞区',
  height_zones: '高度区',
  buildings: '建筑',
  roads: '道路',
  rendezvous_points: '汇合点',
  corridors: '空中走廊',
  airspace_layers: '空域层',
  vertical_channels: '垂直通道',
  layer_transitions: '层间过渡',
  disturbance_zones: '扰动区',
};

/** 任务类型中文标签（与 TaskGenerator 保持一致） */
export const TASK_KIND_LABELS: Record<string, string> = {
  pickup: '取货',
  air_delivery: '空中配送',
  ground_delivery: '地面配送',
  handoff: '交接',
  return: '返航',
};

/** 事件类别中文标签（对应后端 event_category()） */
export const EVENT_CATEGORY_LABELS: Record<string, string> = {
  simulation: '仿真',
  order: '订单',
  task: '任务',
  airspace: '空域',
  conflict: '冲突',
  handoff: '交接',
  fault: '故障',
  algorithm: '算法',
};

export function categoryLabel(category: string): string {
  return EVENT_CATEGORY_LABELS[category] ?? category;
}

/**
 * 事件类型中文标签（对应后端 append_tick_event 里发射的全部类型）。
 * 未收录的类型原样显示英文，不要为了让列好看而猜含义。
 */
export const EVENT_TYPE_LABELS: Record<string, string> = {
  'simulation.created': '仿真已创建',
  'simulation.initialized': '仿真已初始化',
  'simulation.ready': '仿真就绪',
  'simulation.running': '仿真运行中',
  'simulation.paused': '仿真已暂停',
  'simulation.completed': '仿真完成',
  'simulation.failed': '仿真失败',
  'task.assigned': '任务已分配',
  'task.started': '任务开始',
  'task.completed': '任务完成',
  'task.failed': '任务失败',
  'task.rescheduled': '任务重排',
  'route.planned': '路径已规划',
  'route.replan_waiting': '等待重规划',
  'order.assigned': '订单已分配',
  'order.completed': '订单完成',
  'airspace.capacity_alert': '高度层容量告警',
  'airspace.layer_transition': '层间切换',
  'airspace.vertical_channel_denied': '垂直通道被拒',
  'safety.conflict': '安全冲突',
  'safety.violation': '安全违规',
  'air_traffic.vehicle_hovered': '空中悬停等待',
  'ground_traffic.route_invalidated': '地面路径失效',
  'ground_traffic.route_replanned': '地面路径重规划',
  'ground_traffic.vehicle_yielded': '地面车让行',
  'handoff.queued': '交接排队',
  'handoff.waiting': '交接等待',
  'handoff.completed': '交接完成',
  'handoff.failed': '交接失败',
  'algorithm.module_scheduled': '算法模块调度',
  'algorithm.decision_rejected': '算法决策被拒',
  'algorithm.degraded': '算法降级',
  'algorithm.event': '算法事件',
  'event.order_arrival': '外部事件·订单到达',
  'event.vehicle_fault': '外部事件·载具故障',
  'event.no_fly_zone': '外部事件·新增禁飞区',
  'event.no_fly_zone_clear': '外部事件·解除禁飞区',
  'event.road_closure': '外部事件·道路封闭',
  'event.road_reopen': '外部事件·道路恢复',
  'event.handoff': '外部事件·交接控制',
};

export function eventTypeLabel(eventType: string): string {
  return EVENT_TYPE_LABELS[eventType] ?? eventType;
}

/** payload 字段 → 中文标签 */
export const PAYLOAD_KEY_LABELS: Record<string, string> = {
  status: '状态',
  reason: '原因',
  kind: '类型',
  category: '类别',
  seed: '种子',
  strategy: '策略',
  cost: '代价',
  occupancy: '占用',
  capacity: '容量',
  queue_position: '排队位置',
  max_steps: '最大步数',
  step: '步数',
  distance_m: '距离',
  order_id: '订单',
  task_id: '任务',
  vehicle_id: '载具',
  vehicle_ids: '载具',
  from_vehicle_id: '原载具',
  to_vehicle_id: '新载具',
  handoff_point_id: '交接点',
  layer_id: '空域层',
  from_layer_id: '来源层',
  to_layer_id: '目标层',
  warehouse_id: '仓库',
  customer_object_id: '客户点',
  road_id: '道路',
  zone_id: '区域',
  vehicle_type: '载具类型',
  first_arrived: '先到者',
  second_arrived: '后到者',
  algorithm_id: '算法',
  module: '模块',
  code: '告警码',
  message: '说明',
  object_id: '对象',
  route_id: '路径',
  related_vehicle_id: '相关载具',
  segment_index: '路段序号',
};

/** 对用户无意义的内部字段，直接从载荷里隐藏 */
export const HIDDEN_PAYLOAD_KEYS = new Set([
  'scenario_version',
  'algorithm_config_ids',
  'snapshot_id',
  'replay_frame_id',
  'working_scenario_id',
  'waypoints',
  'event_id',
  'layers',
  'polygon',
]);

/** 枚举值 / 短语 → 中文 */
export const VALUE_LABELS: Record<string, string> = {
  created: '已创建',
  initialized: '已初始化',
  ready: '就绪',
  running: '运行中',
  paused: '已暂停',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  waiting: '等待中',
  pending: '待处理',
  assigned: '已分配',
  picking: '取货中',
  delivering: '配送中',
  handed_over: '已交接',
  idle: '待命',
  to_pickup: '前往取货',
  returning: '返航中',
  charging: '充电中',
  fault: '故障',
  low_battery: '低电量',
  pickup: '取货',
  air_delivery: '空中配送',
  ground_delivery: '地面配送',
  handoff: '交接',
  return: '返航',
  'missing handoff point or vehicle': '缺少交接点或载具',
  'assigned vehicle unavailable': '分配的载具不可用',
  'no replacement vehicle': '无替代载具',
  'destination unavailable': '目的地不可用',
  'no usable altitude layer': '无可用高度层',
  'no safe route after replan limit': '重规划次数用尽，无安全路径',
  'no legal layer transition after replan limit': '重规划次数用尽，无合法层间过渡',
  max_steps_reached: '达到最大步数',
  'predecessor task failed': '前置任务失败',
  'handoff task failed': '交接任务失败',
  // 安全检查告警码（safety.violation 的 code / safety.conflict 等）
  BUILDING_COLLISION: '路线穿过建筑',
  NO_FLY_ZONE: '路线进入禁飞区',
  SAFETY_DISTANCE: '载具间距不足',
  SPEED_LIMIT: '超速',
  ALTITUDE_LIMIT: '超出高度限制',
  // 安全告警的具体描述
  'route segment intersects building': '路段与建筑相交',
  'route intersects no-fly zone': '路段进入禁飞区',
  'vehicles are too close': '载具间距过近',
};

/** 路径规划策略 → 中文 */
export const STRATEGY_LABELS: Record<string, string> = {
  grid_astar: '网格 A*',
  dijkstra: 'Dijkstra',
  astar: 'A*',
  time_expanded_astar: '时间扩展 A*',
  baseline: '基线算法',
};

export function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

/**
 * 后端有些字段把 id 加类型前缀（如 path 的 route_id = "vehicle:<uuid>"），
 * 去掉前缀再查表，显示时也不带前缀。
 */
function stripIdPrefix(id: string): string {
  const idx = id.indexOf(':');
  return idx > 0 && idx < id.length - 1 ? id.slice(idx + 1) : id;
}

/** 建立「实体 id → 可读名称」映射，键同时覆盖源 id 与运行时 id。 */
export function buildEntityLabelMap(input: EntityLabelInput): Map<string, string> {
  const labels = new Map<string, string>();
  // 每个实体记住「给定一个 id，该显示成什么」，这样后面登记运行时 id 时能把 id 换成运行时 id。
  // 不这么做的话，标签里嵌的是源 id、事件里写的是运行时 id，用户照着标签去查反而查不到。
  const describeBySourceId = new Map<string, (id: string) => string>();

  const objectName = new Map<string, string>();
  for (const [type, objects] of Object.entries(input.objects ?? {})) {
    const typeLabel = OBJECT_TYPE_LABELS[type] ?? type;
    for (const obj of objects ?? []) {
      if (!obj?.id) continue;
      if (obj.name) objectName.set(obj.id, obj.name);
      describeBySourceId.set(obj.id, (id) =>
        obj.name ? `${typeLabel}·${obj.name}` : `${typeLabel}#${shortId(id)}`,
      );
    }
  }

  for (const v of input.vehicles ?? []) {
    if (!v?.id) continue;
    const typeLabel = v.vehicle_type === 'ugv' ? '地面车' : '无人机';
    describeBySourceId.set(v.id, (id) =>
      v.name ? `${typeLabel}·${v.name}` : `${typeLabel}#${shortId(id)}`,
    );
  }

  for (const o of input.orders ?? []) {
    if (!o?.id) continue;
    // 订单本身没有名字，用它的客户点带上语义：订单#8e3be6（上海配送客户-01，2kg）
    const customer = o.customer_object_id ? objectName.get(o.customer_object_id) : undefined;
    const demand = o.demand != null ? `${o.demand}kg` : '';
    const detail = [customer, demand].filter(Boolean).join('，');
    describeBySourceId.set(o.id, (id) => `订单#${shortId(id)}${detail ? `（${detail}）` : ''}`);
  }

  for (const t of input.tasks ?? []) {
    if (!t?.id) continue;
    const kind = TASK_KIND_LABELS[t.kind ?? ''] ?? '';
    describeBySourceId.set(t.id, (id) => `${kind}任务#${shortId(id)}`);
  }

  for (const [id, describe] of describeBySourceId) labels.set(id, describe(id));

  // 源 id → 运行时 id：用运行时 id 重新生成一次标签，让标签上的 id 与事件里的 id 一致
  const maps = input.sourceIdMaps;
  if (maps) {
    for (const kind of ['objects', 'vehicles', 'orders', 'tasks'] as const) {
      for (const [sourceId, runtimeId] of Object.entries(maps[kind] ?? {})) {
        const describe = describeBySourceId.get(sourceId);
        if (describe && runtimeId) labels.set(runtimeId, describe(runtimeId));
      }
    }
  }

  return labels;
}

/** 查表：先去前缀，再回退到原文 */
export function resolveEntityLabel(id: string, labels: Map<string, string>): string | undefined {
  return labels.get(id) ?? labels.get(stripIdPrefix(id));
}

export function entityLabel(id: string, labels: Map<string, string>): string {
  return resolveEntityLabel(id, labels) ?? shortId(stripIdPrefix(id));
}

/**
 * 载荷里属于内部实现的 id（快照、运行时场景、回放帧等）。
 * 后端会把 payload 里所有 *_id 自动抽进 entity_ids，这些内部 id 混在「实体」列里
 * 只是噪声，显示时按本函数的结果剔除。
 */
export function internalIdsOf(payload: Record<string, unknown> | null | undefined): Set<string> {
  const ids = new Set<string>();
  if (!payload) return ids;
  for (const key of HIDDEN_PAYLOAD_KEYS) {
    const raw = payload[key];
    for (const value of Array.isArray(raw) ? raw : [raw]) {
      if (typeof value === 'string' && value) ids.add(value);
    }
  }
  return ids;
}

/**
 * 把载荷里的 id 换成名称；名称找不到时用载荷自带的语义信息兜底
 * （例如 task_id 配 payload.kind → 「取货任务#93da07」）。
 */
/** 后端有些字段在序列化后是字符串形式的 null/空，直接当没有值 */
function isBlank(raw: unknown): boolean {
  return raw == null || raw === '' || raw === 'null' || raw === 'None' || raw === '[]';
}

function formatScalar(
  key: string,
  raw: unknown,
  labels: Map<string, string>,
  payload: Record<string, unknown>,
): string {
  if (isBlank(raw)) return '';
  if (typeof raw === 'object') return JSON.stringify(raw);
  const str = String(raw);
  const label = resolveEntityLabel(str, labels);
  if (label) return label;
  if (key === 'task_id' || key === 'task_ids') {
    const kind = TASK_KIND_LABELS[String(payload.kind ?? '')] ?? '';
    return `${kind}任务#${shortId(stripIdPrefix(str))}`;
  }
  if (key.endsWith('_id') || key.endsWith('_ids')) return shortId(stripIdPrefix(str));
  return STRATEGY_LABELS[str] ?? VALUE_LABELS[str] ?? str;
}

function formatPayloadValue(
  key: string,
  raw: unknown,
  labels: Map<string, string>,
  payload: Record<string, unknown>,
): string {
  if (raw == null) return '';
  if (Array.isArray(raw)) {
    return raw
      .map((v) => formatScalar(key, v, labels, payload))
      .filter(Boolean)
      .join('、');
  }
  return formatScalar(key, raw, labels, payload);
}

/** 载荷摘要：中文键=可读值，内部字段与空值跳过 */
export function payloadSummary(
  payload: Record<string, unknown> | null | undefined,
  labels: Map<string, string>,
): string {
  if (!payload) return '—';
  const parts: string[] = [];
  for (const [key, raw] of Object.entries(payload)) {
    if (HIDDEN_PAYLOAD_KEYS.has(key)) continue;
    const value = formatPayloadValue(key, raw, labels, payload);
    if (value === '') continue;
    parts.push(`${PAYLOAD_KEY_LABELS[key] ?? key}=${value}`);
  }
  return parts.length ? parts.join('，') : '—';
}

/** 实体列文本；internal 里的 id（快照/运行时场景等内部实现）不显示 */
export function entityListText(
  ids: string[] | null | undefined,
  labels: Map<string, string>,
  internal?: Set<string>,
): string {
  const shown = (ids ?? []).filter((id) => !internal?.has(id));
  if (shown.length === 0) return '—';
  // 同一实体常被多个字段引用（如 safety.violation 的 vehicle_id 与 route_id），去重后再显示
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const id of shown) {
    const text = entityLabel(id, labels);
    if (seen.has(text)) continue;
    seen.add(text);
    parts.push(text);
  }
  return parts.join('，');
}
