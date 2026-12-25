<template>
  <div class="event-log-panel">
    <!-- 筛选栏 -->
    <div class="filter-bar">
      <el-select v-model="filters.category" placeholder="事件类别" size="small" clearable style="width:130px">
        <el-option v-for="c in categories" :key="c" :label="categoryLabel(c)" :value="c" />
      </el-select>
      <!-- 筛选项的取值必须是后端的事件类型英文串，中文只做显示（对接文档要求） -->
      <el-select v-model="filters.event_type" placeholder="事件类型" size="small" clearable filterable allow-create default-first-option style="width:220px">
        <el-option v-for="t in eventTypeOptions" :key="t" :label="`${eventTypeLabel(t)}（${t}）`" :value="t" />
      </el-select>
      <el-input v-model="filters.entity_id" placeholder="实体 ID（运行内 id）" size="small" clearable style="width:170px" />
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
      <el-table-column label="事件类型" min-width="230">
        <template #default="{ row }">
          <span class="event-type-zh">{{ eventTypeLabel(row.event_type) }}</span>
          <span v-if="eventTypeLabel(row.event_type) !== row.event_type" class="event-type-en">
            {{ row.event_type }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="类别" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="categoryTagType(row.category)">{{ categoryLabel(row.category) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="实体" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          {{ entityListText(row.entity_ids, labelMap, internalIdsOf(row.payload)) }}
        </template>
      </el-table-column>
      <el-table-column label="载荷" min-width="280" show-overflow-tooltip>
        <template #default="{ row }">{{ payloadSummary(row.payload, labelMap) }}</template>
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
import { ref, reactive, onMounted, watch } from 'vue';
import { getEventLog, getObjects, getVehicles, getOrders, getTasks, getRun } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatSimulationTime } from '@/utils/format';
import {
  EVENT_TYPE_LABELS,
  buildEntityLabelMap,
  categoryLabel,
  entityListText,
  eventTypeLabel,
  internalIdsOf,
  payloadSummary,
  type SourceIdMaps,
} from '@utils/event-labels';
import type {
  RunEventLogItem,
  ObjectsLayerData,
  Vehicle,
  Order,
  DeliveryTask,
  SimulationRun,
} from '@/types/index';

const props = defineProps<{ runId: string; scenarioId: string }>();
const emit = defineEmits<{ seek: [simulationTime: number] }>();

// 与后端 event_category() 返回的真实类别保持一致
const categories = ['simulation', 'order', 'task', 'airspace', 'conflict', 'handoff', 'fault', 'algorithm'];
// 已知事件类型，供筛选下拉选择（未收录的类型仍可直接输入）
const eventTypeOptions = Object.keys(EVENT_TYPE_LABELS);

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

function categoryTagType(c: string): 'success' | 'info' | 'warning' | 'danger' | 'primary' {
  if (c === 'conflict' || c === 'fault') return 'danger';
  if (c === 'handoff') return 'warning';
  if (c === 'task' || c === 'order') return 'success';
  if (c === 'algorithm') return 'primary';
  return 'info';
}

// ===== 实体名称映射 =====
//
// 事件里的实体 id 是「运行时 id」：后端每次运行都会把场景克隆一份，对象/载具/订单/任务
// 全部换新 UUID，事件只记克隆后的 id。而 getObjects/getVehicles 拉回来的原场景数据带的是
// 「源 id」。两边唯一对应的桥是 run.config.source_id_maps，缺了它所有名称都查不到，
// 只能退化显示成 8 位短 id —— 这就是事件日志「全是乱码 id」的原因。
const labelMap = ref<Map<string, string>>(new Map());

async function loadEntityLabels() {
  const scenarioId = props.scenarioId;
  const runId = props.runId;
  if (!scenarioId) {
    labelMap.value = new Map();
    return;
  }
  try {
    const [objRes, vehRes, ordRes, taskRes, runRes] = await Promise.all([
      getObjects(scenarioId),
      getVehicles(scenarioId).catch(() => null),
      getOrders(scenarioId).catch(() => null),
      getTasks(scenarioId).catch(() => null),
      // 运行时 id ↔ 源 id 的映射表在运行的 config 里，只有后端知道，前端拉不到就没法还原名称
      getRun(runId).catch(() => null),
    ]);
    const layers = unwrapResponse<ObjectsLayerData>(objRes.data) as unknown as Record<
      string,
      { id: string; name?: string }[] | undefined
    >;
    const run = runRes ? unwrapResponse<SimulationRun>(runRes.data) : null;
    const sourceIdMaps = (run?.config?.source_id_maps ?? null) as SourceIdMaps | null;

    // 请求期间切换了运行/场景：这批标签已经不属于当前列表，丢掉
    if (props.runId !== runId || props.scenarioId !== scenarioId) return;

    labelMap.value = buildEntityLabelMap({
      objects: layers,
      vehicles: vehRes ? unwrapResponse<Vehicle[]>(vehRes.data) : null,
      orders: ordRes ? unwrapResponse<Order[]>(ordRes.data) : null,
      tasks: taskRes ? unwrapResponse<DeliveryTask[]>(taskRes.data) : null,
      sourceIdMaps,
    });
  } catch {
    // 场景可能已删除/修改，回退到短 id 显示
    labelMap.value = new Map();
  }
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

// 面板挂在 el-tab-pane 里不会随切换运行而重建，换运行后必须自己重新取数，
// 否则会拿 A 的标签去解释 B 的事件。
watch(
  () => [props.runId, props.scenarioId],
  () => {
    page.value = 1;
    loadEntityLabels();
    query();
  },
);
</script>

<style scoped>
.event-log-panel{height:100%;display:flex;flex-direction:column}
.filter-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.total-hint{font-size:12px;color:#909399}
.event-type-zh{color:#303133}
.event-type-en{margin-left:6px;font-size:11px;color:#c0c4cc;font-family:monospace}
.pagination{display:flex;justify-content:flex-end;margin-top:10px}
:deep(.clickable-row){cursor:pointer}
</style>
