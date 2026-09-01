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
      <el-table-column prop="order_count" label="订单数" width="80" align="right" />
      <el-table-column prop="completed_order_count" label="完成订单" width="90" align="right" />
      <el-table-column label="完成率" width="90" align="right">
        <template #default="{ row }">{{ formatPercent(row.completion_rate) }}</template>
      </el-table-column>
      <el-table-column label="平均配送时长" width="115" align="right">
        <template #default="{ row }">{{ formatDuration(row.average_delivery_time_seconds) }}</template>
      </el-table-column>
      <el-table-column label="总运输距离" width="115" align="right">
        <template #default="{ row }">{{ formatDistance(row.total_transport_distance_m) }}</template>
      </el-table-column>
      <el-table-column label="仿真时长" width="95" align="right">
        <template #default="{ row }">{{ formatSimulationTime(row.elapsed_simulation_time_seconds) }}</template>
      </el-table-column>
      <el-table-column label="UAV 距离" width="105" align="right">
        <template #default="{ row }">{{ formatDistance(row.uav_distance_m) }}</template>
      </el-table-column>
      <el-table-column label="UGV 距离" width="105" align="right">
        <template #default="{ row }">{{ formatDistance(row.ugv_distance_m) }}</template>
      </el-table-column>
      <el-table-column prop="uav_conflict_count" label="UAV 冲突" width="90" align="right" />
      <el-table-column prop="handoff_count" label="交接次数" width="90" align="right" />
      <el-table-column label="协同完成率" width="100" align="right">
        <template #default="{ row }">{{ formatPercent(row.coordination_completion_rate) }}</template>
      </el-table-column>
      <el-table-column prop="algorithm_call_count" label="算法调用" width="90" align="right" />
      <el-table-column prop="algorithm_replan_count" label="重规划" width="80" align="right" />
    </el-table>

    <!-- 指标对比图 -->
    <div v-if="result" class="chart-toolbar">
      <span class="chart-label">指标对比</span>
      <el-select v-model="selectedMetric" size="small" style="width:220px" @change="renderChart">
        <el-option v-for="m in metricOptions" :key="m.value" :label="m.label" :value="m.value" />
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
import {
  formatDistance,
  formatDuration,
  formatPercent,
  formatSimulationTime,
} from '@/utils/format';
import type { EChartsOption } from 'echarts';
import type { SimulationRun, CompareResult } from '@/types/index';

const props = defineProps<{ runs: SimulationRun[]; selectedRunId: string }>();

const selectedRunIds = ref<string[]>([props.selectedRunId]);
const result = ref<CompareResult | null>(null);
const loading = ref(false);
const selectedMetric = ref('');

const chartRef = ref<HTMLDivElement | null>(null);
const { setOption, resize } = useECharts(chartRef);

// 可比较指标元数据：中文名 + 单位 + 格式化（与后端 /compare 的 metric_series 键对齐）
const METRIC_META: Record<string, { label: string; unit?: string; format?: (v: number) => string }> = {
  order_count: { label: '订单总数' },
  completed_order_count: { label: '完成订单数' },
  completion_rate: { label: '完成率', format: formatPercent },
  average_delivery_time_seconds: { label: '平均配送时长', unit: 's', format: formatDuration },
  total_transport_distance_m: { label: '总运输距离', unit: 'm', format: formatDistance },
  elapsed_simulation_time_seconds: { label: '仿真时长', unit: 's', format: formatSimulationTime },
  uav_total_distance_m: { label: 'UAV 总距离', unit: 'm', format: formatDistance },
  uav_total_waiting_time_seconds: { label: 'UAV 总等待', unit: 's', format: formatDuration },
  uav_total_conflict_count: { label: 'UAV 冲突次数' },
  uav_total_empty_time_seconds: { label: 'UAV 空载时长', unit: 's', format: formatDuration },
  ugv_total_distance_m: { label: 'UGV 总距离', unit: 'm', format: formatDistance },
  ugv_total_waiting_time_seconds: { label: 'UGV 总等待', unit: 's', format: formatDuration },
  ugv_total_handoff_count: { label: 'UGV 交接次数' },
  ugv_average_utilization_rate: { label: 'UGV 平均利用率', format: formatPercent },
  average_handoff_waiting_seconds: { label: '平均交接等待', unit: 's', format: formatDuration },
  average_synchronization_error_seconds: { label: '平均同步误差', unit: 's' },
  coordination_completion_rate: { label: '协同完成率', format: formatPercent },
  algorithm_call_count: { label: '算法调用次数' },
  algorithm_failure_count: { label: '算法失败次数' },
  algorithm_average_duration_ms: { label: '算法平均耗时', unit: 'ms' },
  algorithm_replan_count: { label: '重规划次数' },
};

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

function formatMetric(name: string, value: number): string {
  const meta = METRIC_META[name];
  if (meta?.format) return meta.format(value);
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

const metricNames = computed(() => Object.keys(result.value?.metric_series ?? {}));

const metricOptions = computed(() =>
  metricNames.value.map((key) => ({ value: key, label: METRIC_META[key]?.label ?? key })),
);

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
    elapsed_simulation_time_seconds: analysis.summary.elapsed_simulation_time_seconds,
    uav_distance_m: analysis.uav.total_distance_m,
    ugv_distance_m: analysis.ugv.total_distance_m,
    uav_conflict_count: analysis.uav.total_conflict_count,
    handoff_count: analysis.collaboration.handoff_count,
    coordination_completion_rate: analysis.collaboration.coordination_completion_rate,
    algorithm_call_count: analysis.algorithms.reduce((sum, a) => sum + a.call_count, 0),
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
    selectedMetric.value = metricNames.value[0] ?? '';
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
  const meta = METRIC_META[metric];
  const option: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value) => formatMetric(metric, Number(value)),
    },
    grid: { left: 60, right: 20, top: 30, bottom: 60 },
    xAxis: {
      type: 'category',
      data: points.map((p) => runName(p.run_id)),
      axisLabel: { rotate: 30 },
    },
    yAxis: { type: 'value', name: meta?.unit ?? '' },
    series: [
      {
        name: meta?.label ?? metric,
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
