<template>
  <div class="event-log-panel">
    <!-- 筛选栏 -->
    <div class="filter-bar">
      <el-select v-model="filters.category" placeholder="事件类别" size="small" clearable style="width:130px">
        <el-option v-for="c in categories" :key="c" :label="categoryLabel(c)" :value="c" />
      </el-select>
      <el-input v-model="filters.event_type" placeholder="事件类型（如 safety.violation）" size="small" clearable style="width:220px" />
      <el-input v-model="filters.entity_id" placeholder="实体 ID" size="small" clearable style="width:160px" />
      <el-input-number v-model="filters.from_time" :min="0" :step="60" size="small" placeholder="起始时间(s)" style="width:130px" controls-position="right" />
      <el-input-number v-model="filters.to_time" :min="0" :step="60" size="small" placeholder="结束时间(s)" style="width:130px" controls-position="right" />
      <el-button size="small" type="primary" :loading="loading" @click="query">查询</el-button>
      <el-button size="small" @click="reset">重置</el-button>
      <span class="total-hint">共 {{ total }} 条</span>
    </div>

    <!-- 事件表格 -->
    <el-table
      v-loading="loading"
      :data="items"
      size="small"
      border
      height="520"
      @row-click="onRowClick"
      row-class-name="clickable-row"
    >
      <el-table-column prop="sequence" label="序号" width="80" align="right" />
      <el-table-column label="时间" width="110" align="right">
        <template #default="{ row }">{{ formatSimulationTime(row.simulation_time) }}</template>
      </el-table-column>
      <el-table-column prop="event_type" label="事件类型" min-width="170" show-overflow-tooltip />
      <el-table-column label="类别" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="categoryTagType(row.category)">{{ categoryLabel(row.category) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="实体" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">{{ entityListText(row.entity_ids) }}</template>
      </el-table-column>
      <el-table-column label="载荷" min-width="240" show-overflow-tooltip>
        <template #default="{ row }">{{ payloadSummary(row.payload) }}</template>
      </el-table-column>
    </el-table>

    <!-- 分页 -->
    <div class="pagination">
      <el-pagination
        layout="prev, pager, next, total"
        :total="total"
        :page-size="limit"
        :current-page="page"
        @current-change="onPageChange"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { getEventLog, getObjects, getVehicles, getOrders, getTasks } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatSimulationTime } from '@/utils/format';
import type {
  RunEventLogItem,
  ObjectsLayerData,
  Vehicle,
  Order,
  DeliveryTask,
} from '@/types/index';

const props = defineProps<{ runId: string; scenarioId: string }>();
const emit = defineEmits<{ seek: [simulationTime: number] }>();

// 与后端 event_category() 返回的真实类别保持一致
const categories = ['simulation', 'order', 'task', 'airspace', 'conflict', 'handoff', 'fault', 'algorithm'];

const filters = reactive({
  category: '',
  event_type: '',
  entity_id: '',
  from_time: undefined as number | undefined,
  to_time: undefined as number | undefined,
});

const items = ref<RunEventLogItem[]>([]);
const total = ref(0);
const page = ref(1);
const limit = 50;
const loading = ref(false);

function categoryLabel(c: string): string {
  const map: Record<string, string> = {
    simulation: '仿真', order: '订单', task: '任务', airspace: '空域',
    conflict: '冲突', handoff: '交接', fault: '故障', algorithm: '算法',
  };
  return map[c] || c;
}

function categoryTagType(c: string): 'success' | 'info' | 'warning' | 'danger' | 'primary' {
  if (c === 'conflict' || c === 'fault') return 'danger';
  if (c === 'handoff') return 'warning';
  if (c === 'task' || c === 'order') return 'success';
  if (c === 'algorithm') return 'primary';
  return 'info';
}

// ===== 实体名称映射：把事件里的 UUID 换成用户可读的说明 =====

// 场景对象类型 → 中文标签
const OBJECT_TYPE_LABELS: Record<string, string> = {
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

// payload 字段 → 中文标签
const PAYLOAD_KEY_LABELS: Record<string, string> = {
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
  order_id: '订单',
  task_id: '任务',
  vehicle_id: '载具',
  from_vehicle_id: '原载具',
  to_vehicle_id: '新载具',
  handoff_point_id: '交接点',
  layer_id: '空域层',
  warehouse_id: '仓库',
  customer_object_id: '客户点',
  first_arrived: '先到者',
  second_arrived: '后到者',
};

// 对用户无意义的内部字段，直接从载荷里隐藏
const HIDDEN_PAYLOAD_KEYS = new Set([
  'scenario_version',
  'algorithm_config_ids',
  'snapshot_id',
  'replay_frame_id',
  'working_scenario_id',
  'waypoints',
  'event_id',
  'layers',
]);

// 常见枚举值 → 中文
const VALUE_LABELS: Record<string, string> = {
  created: '已创建', ready: '就绪', running: '运行中', paused: '已暂停',
  completed: '已完成', failed: '失败', cancelled: '已取消',
  pickup: '取货', air_delivery: '空中配送', ground_delivery: '地面配送',
  handoff: '交接', return: '返程',
  fault: '故障', low_battery: '低电量',
  'missing handoff point or vehicle': '缺少交接点或载具',
  'assigned vehicle unavailable': '分配的载具不可用',
  'no replacement vehicle': '无替代载具',
  'destination unavailable': '目的地不可用',
  'no usable altitude layer': '无可用高度层',
  'no safe route after replan limit': '重规划次数用尽，无安全路径',
  'no legal layer transition after replan limit': '重规划次数用尽，无合法层间过渡',
  max_steps_reached: '达到最大步数',
};

// 实体 id → 可读标签（车辆、场景对象有名称；订单/任务生成短标签）
const entityLabelMap = ref<Map<string, string>>(new Map());

async function loadEntityLabels() {
  if (!props.scenarioId) return;
  const map = new Map<string, string>();
  try {
    const [objRes, vehRes, ordRes, taskRes] = await Promise.all([
      getObjects(props.scenarioId),
      getVehicles(props.scenarioId).catch(() => null),
      getOrders(props.scenarioId).catch(() => null),
      getTasks(props.scenarioId).catch(() => null),
    ]);
    const layers = unwrapResponse<ObjectsLayerData>(objRes.data) as unknown as Record<
      string,
      { id: string; name: string }[] | undefined
    >;
    for (const [type, objects] of Object.entries(layers)) {
      const typeLabel = OBJECT_TYPE_LABELS[type] ?? type;
      for (const obj of objects ?? []) {
        if (obj.id && obj.name) map.set(obj.id, `${typeLabel}·${obj.name}`);
      }
    }
    if (vehRes) {
      for (const v of unwrapResponse<Vehicle[]>(vehRes.data)) {
        map.set(v.id, `${v.vehicle_type === 'uav' ? '无人机' : '地面车'}·${v.name}`);
      }
    }
    if (ordRes) {
      for (const o of unwrapResponse<Order[]>(ordRes.data)) {
        map.set(o.id, `订单#${o.id.slice(0, 6)}`);
      }
    }
    if (taskRes) {
      for (const t of unwrapResponse<DeliveryTask[]>(taskRes.data)) {
        map.set(t.id, `任务#${t.id.slice(0, 6)}`);
      }
    }
  } catch {
    // 场景可能已删除/修改，回退到短 id 显示
  }
  entityLabelMap.value = map;
}

function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

function entityText(id: string): string {
  return entityLabelMap.value.get(id) ?? shortId(id);
}

function entityListText(ids: string[] | undefined): string {
  if (!ids || ids.length === 0) return '—';
  return ids.map(entityText).join('，');
}

function formatPayloadValue(key: string, raw: unknown): string {
  if (raw == null) return '';
  if (Array.isArray(raw)) {
    return raw.map((v) => formatScalar(key, v)).filter(Boolean).join('、');
  }
  return formatScalar(key, raw);
}

function formatScalar(key: string, raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'object') return JSON.stringify(raw);
  const str = String(raw);
  // 命中实体映射的 id 直接显示名称
  const label = entityLabelMap.value.get(str);
  if (label) return label;
  if (key.endsWith('_id') || key.endsWith('_ids')) return shortId(str);
  return VALUE_LABELS[str] ?? str;
}

function payloadSummary(payload: Record<string, unknown>): string {
  if (!payload) return '—';
  const parts: string[] = [];
  for (const [key, raw] of Object.entries(payload)) {
    if (HIDDEN_PAYLOAD_KEYS.has(key)) continue;
    const value = formatPayloadValue(key, raw);
    if (value === '') continue;
    parts.push(`${PAYLOAD_KEY_LABELS[key] ?? key}=${value}`);
  }
  return parts.length ? parts.join('，') : '—';
}

async function query() {
  loading.value = true;
  try {
    const res = await getEventLog(props.runId, {
      category: filters.category || undefined,
      event_type: filters.event_type || undefined,
      entity_id: filters.entity_id || undefined,
      from_time: filters.from_time,
      to_time: filters.to_time,
      offset: (page.value - 1) * limit,
      limit,
    });
    const data = unwrapResponse<RunEventLogItem[] | { items?: RunEventLogItem[]; total?: number }>(res.data);
    const pageData = Array.isArray(data) ? null : data;
    items.value = Array.isArray(data) ? data : (pageData?.items ?? []);
    total.value = Array.isArray(data) ? data.length : (pageData?.total ?? items.value.length);
  } catch {
    items.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function reset() {
  filters.category = '';
  filters.event_type = '';
  filters.entity_id = '';
  filters.from_time = undefined;
  filters.to_time = undefined;
  page.value = 1;
  query();
}

function onPageChange(p: number) {
  page.value = p;
  query();
}

function onRowClick(row: RunEventLogItem) {
  emit('seek', row.simulation_time);
}

onMounted(() => {
  loadEntityLabels();
  query();
});
</script>

<style scoped>
.event-log-panel{height:100%;display:flex;flex-direction:column}
.filter-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.total-hint{font-size:12px;color:#909399}
.entity-ids{font-size:12px;color:#606266;font-family:monospace}
.pagination{display:flex;justify-content:flex-end;margin-top:10px}
:deep(.clickable-row){cursor:pointer}
</style>
