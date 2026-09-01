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
      <el-table-column label="实体" min-width="160">
        <template #default="{ row }">
          <span class="entity-ids">{{ (row.entity_ids || []).join(', ') }}</span>
        </template>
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
import { getEventLog } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatSimulationTime } from '@/utils/format';
import type { RunEventLogItem } from '@/types/index';

const props = defineProps<{ runId: string }>();
const emit = defineEmits<{ seek: [simulationTime: number] }>();

const categories = ['safety', 'handoff', 'route', 'task', 'order', 'vehicle', 'airspace', 'system'];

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
    safety: '安全', handoff: '交接', route: '路线', task: '任务',
    order: '订单', vehicle: '载具', airspace: '空域', system: '系统',
  };
  return map[c] || c;
}

function categoryTagType(c: string): 'success' | 'info' | 'warning' | 'danger' | 'primary' {
  if (c === 'safety') return 'danger';
  if (c === 'handoff') return 'warning';
  if (c === 'task' || c === 'order') return 'success';
  return 'info';
}

function payloadSummary(payload: Record<string, unknown>): string {
  if (!payload) return '';
  const entries = Object.entries(payload).slice(0, 3);
  return entries.map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' ');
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

onMounted(query);
</script>

<style scoped>
.event-log-panel{height:100%;display:flex;flex-direction:column}
.filter-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.total-hint{font-size:12px;color:#909399}
.entity-ids{font-size:12px;color:#606266;font-family:monospace}
.pagination{display:flex;justify-content:flex-end;margin-top:10px}
:deep(.clickable-row){cursor:pointer}
</style>
