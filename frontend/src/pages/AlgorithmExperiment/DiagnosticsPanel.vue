<template>
  <div class="diag">
    <div v-if="!scenarioId" class="diag__empty">
      <el-empty description="请先选择一个场景" />
    </div>

    <template v-else>
      <div class="diag__toolbar">
        <el-select v-model="filterStatus" placeholder="全部状态" clearable style="width: 160px" @change="loadList">
          <el-option label="成功" value="succeeded" />
          <el-option label="失败" value="failed" />
        </el-select>
        <el-select v-model="filterCategory" placeholder="全部类别" clearable style="width: 180px" @change="loadList">
          <el-option v-for="o in CATEGORY_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
        <div class="diag__spacer" />
        <el-button :loading="loading" @click="loadList">刷新</el-button>
      </div>

      <el-table v-loading="loading" :data="list" size="default">
        <el-table-column label="时间" width="170">
          <template #default="{ row }">{{ formatDateTime(row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="类别" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="categoryTag(row.category)" effect="plain">
              {{ categoryLabel(row.category) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="算法" min-width="140" />
        <el-table-column prop="version" label="版本" width="90" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="DIAGNOSTIC_STATUS_TAG[row.status] ?? 'info'">
              {{ DIAGNOSTIC_STATUS_LABELS[row.status] ?? row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="耗时" width="110">
          <template #default="{ row }">{{ row.duration_ms }} ms</template>
        </el-table-column>
        <el-table-column label="错误信息" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">{{ row.error_message ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">详情</el-button>
          </template>
        </el-table-column>
        <template #empty><el-empty description="暂无诊断记录" :image-size="60" /></template>
      </el-table>
    </template>

    <el-drawer v-model="detailVisible" title="诊断详情" size="560px">
      <template v-if="detail">
        <el-descriptions :column="1" border size="small">
          <el-descriptions-item label="状态">
            <el-tag size="small" :type="DIAGNOSTIC_STATUS_TAG[detail.status] ?? 'info'">
              {{ DIAGNOSTIC_STATUS_LABELS[detail.status] ?? detail.status }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="算法">
            {{ detail.category }} / {{ detail.name }} · v{{ detail.version }}
          </el-descriptions-item>
          <el-descriptions-item label="耗时">{{ detail.duration_ms }} ms</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatDateTime(detail.created_at) }}</el-descriptions-item>
          <el-descriptions-item v-if="detail.run_id" label="仿真运行">{{ detail.run_id }}</el-descriptions-item>
          <el-descriptions-item v-if="detail.config_id" label="配置">{{ detail.config_id }}</el-descriptions-item>
          <el-descriptions-item v-if="detail.error_code" label="错误码">{{ detail.error_code }}</el-descriptions-item>
          <el-descriptions-item v-if="detail.error_message" label="错误信息">
            {{ detail.error_message }}
          </el-descriptions-item>
        </el-descriptions>

        <el-collapse v-if="detail.error_trace" class="diag__block">
          <el-collapse-item title="错误堆栈 (traceback)">
            <pre class="diag__raw">{{ detail.error_trace }}</pre>
          </el-collapse-item>
        </el-collapse>

        <el-collapse class="diag__block">
          <el-collapse-item title="输入摘要 (input_summary)">
            <pre class="diag__raw">{{ JSON.stringify(detail.input_summary ?? {}, null, 2) }}</pre>
          </el-collapse-item>
          <el-collapse-item title="输出摘要 (output_summary)">
            <pre class="diag__raw">{{ JSON.stringify(detail.output_summary ?? {}, null, 2) }}</pre>
          </el-collapse-item>
        </el-collapse>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { getAlgorithmDiagnostics, getAlgorithmDiagnostic } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatDateTime } from '@/utils/format';
import {
  categoryLabel,
  categoryTag,
  CATEGORY_OPTIONS,
  DIAGNOSTIC_STATUS_LABELS,
  DIAGNOSTIC_STATUS_TAG,
} from '@/utils/algorithm-labels';
import type { AlgorithmDiagnostic } from '@/types/index';

const props = defineProps<{ scenarioId: string | null }>();

const list = ref<AlgorithmDiagnostic[]>([]);
const loading = ref(false);
const filterStatus = ref('');
const filterCategory = ref('');

const detailVisible = ref(false);
const detail = ref<AlgorithmDiagnostic | null>(null);

async function loadList() {
  if (!props.scenarioId) return;
  loading.value = true;
  try {
    const res = await getAlgorithmDiagnostics(props.scenarioId, {
      status: (filterStatus.value || undefined) as 'succeeded' | 'failed' | undefined,
      category: filterCategory.value || undefined,
    });
    list.value = unwrapResponse<AlgorithmDiagnostic[]>(res.data);
  } finally {
    loading.value = false;
  }
}

async function openDetail(row: AlgorithmDiagnostic) {
  detail.value = row;
  detailVisible.value = true;
  try {
    const res = await getAlgorithmDiagnostic(props.scenarioId!, row.id);
    detail.value = unwrapResponse<AlgorithmDiagnostic>(res.data);
  } catch {
    // 详情拉取失败则回退到列表行数据
  }
}

loadList();
watch(() => props.scenarioId, loadList);
</script>

<style scoped>
.diag {
  padding: 4px 0;
}
.diag__empty {
  padding: 24px 0;
}
.diag__toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.diag__spacer {
  flex: 1;
}
.diag__block {
  margin-top: 16px;
}
.diag__raw {
  max-height: 280px;
  overflow: auto;
  font-size: 12px;
  background: #f5f7fa;
  padding: 8px;
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
