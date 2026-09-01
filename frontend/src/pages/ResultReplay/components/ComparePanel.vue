<template>
  <div class="compare-panel">
    <!-- 选择运行 -->
    <div class="compare-bar">
      <el-select
        v-model="selectedRunIds"
        multiple
        collapse-tags
        collapse-tags-tooltip
        placeholder="选择 2-20 个运行进行对比"
        size="small"
        style="flex:1;min-width:260px"
      >
        <el-option v-for="r in runs" :key="r.id" :label="runName(r.id)" :value="r.id" />
      </el-select>
      <el-button
        type="primary"
        size="small"
        :disabled="selectedRunIds.length < 2"
        :loading="loading"
        @click="compare"
      >
        开始对比
      </el-button>
    </div>

    <!-- 汇总对比表 -->
    <el-table v-if="result" :data="summaryRows" size="small" border style="margin-bottom:16px">
      <el-table-column prop="name" label="运行" min-width="140" fixed />
      <el-table-column prop="order_count" label="订单数" width="90" align="right" />
      <el-table-column prop="completed_order_count" label="完成订单" width="90" align="right" />
      <el-table-column label="完成率" width="100" align="right">
        <template #default="{ row }">{{ formatPercent(row.completion_rate) }}</template>
      </el-table-column>
      <el-table-column label="平均配送时长" width="120" align="right">
        <template #default="{ row }">{{ formatDuration(row.average_delivery_time_seconds) }}</template>
      </el-table-column>
      <el-table-column label="总运输距离" width="120" align="right">
        <template #default="{ row }">{{ formatDistance(row.total_transport_distance_m) }}</template>
      </el-table-column>
      <el-table-column prop="algorithm_replan_count" label="重规划次数" width="100" align="right" />
    </el-table>

    <!-- 指标对比图 -->
    <div v-if="result" class="chart-toolbar">
      <span class="chart-label">指标对比</span>
      <el-select v-model="selectedMetric" size="small" style="width:220px" @change="renderChart">
        <el-option v-for="m in metricNames" :key="m" :label="m" :value="m" />
      </el-select>
    </div>
    <div ref="chartRef" v-show="result" class="compare-chart"></div>

    <el-empty v-if="!loading && !result" description="选择两个及以上运行开始对比" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick } from 'vue';
import { ElMessage } from 'element-plus';
import { compareRuns } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { useECharts } from '@/composables/useECharts';
import { formatDistance, formatDuration, formatPercent } from '@/utils/format';
import type { EChartsOption } from 'echarts';
import type { SimulationRun, CompareResult } from '@/types/index';

const props = defineProps<{ runs: SimulationRun[]; selectedRunId: string }>();

const selectedRunIds = ref<string[]>([props.selectedRunId]);
const result = ref<CompareResult | null>(null);
const loading = ref(false);
const selectedMetric = ref('');

const chartRef = ref<HTMLDivElement | null>(null);
const { setOption, resize } = useECharts(chartRef);

function shortId(id: string): string {
  return id.slice(0, 8);
}

function runName(id: string): string {
  const run = props.runs.find((r) => r.id === id);
  if (!run) return shortId(id);
  const cfg = run.config as Record<string, unknown> | undefined;
  const dn = cfg?.display_name;
  return typeof dn === 'string' && dn ? dn : shortId(id);
}

const metricNames = computed(() => Object.keys(result.value?.metric_series ?? {}));

// 汇总行：与提交的 run_ids 顺序对齐（后端按相同顺序返回 runs[]）
const summaryRows = computed(() => {
  if (!result.value) return [];
  return result.value.runs.map((analysis, i) => ({
    name: runName(selectedRunIds.value[i] ?? ''),
    order_count: analysis.summary.order_count,
    completed_order_count: analysis.summary.completed_order_count,
    completion_rate: analysis.summary.completion_rate,
    average_delivery_time_seconds: analysis.summary.average_delivery_time_seconds,
    total_transport_distance_m: analysis.summary.total_transport_distance_m,
    algorithm_replan_count: analysis.algorithm_replan_count,
  }));
});

async function compare() {
  if (selectedRunIds.value.length < 2) {
    ElMessage.warning('请至少选择两个运行');
    return;
  }
  loading.value = true;
  try {
    const res = await compareRuns(selectedRunIds.value);
    result.value = unwrapResponse<CompareResult>(res.data);
    const names = metricNames.value;
    selectedMetric.value = names[0] ?? '';
    await nextTick();
    resize();
    renderChart();
  } catch {
    result.value = null;
  } finally {
    loading.value = false;
  }
}

function renderChart() {
  const metric = selectedMetric.value;
  const points = result.value?.metric_series?.[metric] ?? [];
  const option: EChartsOption = {
    tooltip: { trigger: 'axis' },
    grid: { left: 50, right: 20, top: 30, bottom: 60 },
    xAxis: {
      type: 'category',
      data: points.map((p) => runName(p.run_id)),
      axisLabel: { rotate: 30 },
    },
    yAxis: { type: 'value' },
    series: [
      {
        name: metric,
        type: 'bar',
        barMaxWidth: 60,
        data: points.map((p) => p.value),
      },
    ],
  };
  setOption(option);
}
</script>

<style scoped>
.compare-bar{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.chart-toolbar{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.chart-label{font-size:13px;color:#606266}
.compare-chart{height:320px;width:100%}
</style>
