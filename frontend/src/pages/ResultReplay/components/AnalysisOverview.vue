<template>
  <div v-loading="loading" class="analysis-overview">
    <!-- 汇总指标卡片 -->
    <div v-if="analysis" class="summary-cards">
      <el-card v-for="card in summaryCards" :key="card.label" shadow="hover" class="metric-card">
        <div class="metric-value" :style="{ color: card.color }">{{ card.value }}</div>
        <div class="metric-label">{{ card.label }}</div>
      </el-card>
    </div>

    <!-- 明细指标 -->
    <div v-if="analysis" class="detail-tabs">
      <el-tabs type="border-card">
        <!-- UAV -->
        <el-tab-pane :label="`UAV 指标 (${analysis.uav.vehicle_count})`">
          <el-table :data="analysis.uav.vehicles" size="small" border>
            <el-table-column prop="name" label="载具" min-width="110" />
            <el-table-column prop="vehicle_type" label="类型" width="60" />
            <el-table-column label="行驶距离" width="110" align="right">
              <template #default="{ row }">{{ formatDistance(row.distance_m) }}</template>
            </el-table-column>
            <el-table-column label="平均速度" width="100" align="right">
              <template #default="{ row }">{{ speedText(row.distance_m, row.utilization_rate) }}</template>
            </el-table-column>
            <el-table-column label="等待时长" width="95" align="right">
              <template #default="{ row }">{{ formatDuration(row.waiting_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="conflict_count" label="冲突" width="70" align="right" />
            <el-table-column label="空载时长" width="95" align="right">
              <template #default="{ row }">{{ formatDuration(row.empty_time_seconds) }}</template>
            </el-table-column>
            <el-table-column label="空载率" width="80" align="right">
              <template #default="{ row }">{{ rateText(row.empty_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="handoff_count" label="交接" width="70" align="right" />
            <el-table-column label="利用率" width="85" align="right">
              <template #default="{ row }">{{ formatPercent(row.utilization_rate) }}</template>
            </el-table-column>
          </el-table>
          <div class="agg-line">
            <span>总距离 {{ formatDistance(analysis.uav.total_distance_m) }}</span>
            <span>总冲突 {{ analysis.uav.total_conflict_count }}</span>
            <span>平均利用率 {{ formatPercent(analysis.uav.average_utilization_rate) }}</span>
          </div>
        </el-tab-pane>

        <!-- UGV -->
        <el-tab-pane :label="`UGV 指标 (${analysis.ugv.vehicle_count})`">
          <el-table :data="analysis.ugv.vehicles" size="small" border>
            <el-table-column prop="name" label="载具" min-width="110" />
            <el-table-column prop="vehicle_type" label="类型" width="60" />
            <el-table-column label="行驶距离" width="110" align="right">
              <template #default="{ row }">{{ formatDistance(row.distance_m) }}</template>
            </el-table-column>
            <el-table-column label="平均速度" width="100" align="right">
              <template #default="{ row }">{{ speedText(row.distance_m, row.utilization_rate) }}</template>
            </el-table-column>
            <el-table-column label="等待时长" width="95" align="right">
              <template #default="{ row }">{{ formatDuration(row.waiting_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="conflict_count" label="冲突" width="70" align="right" />
            <el-table-column label="空载时长" width="95" align="right">
              <template #default="{ row }">{{ formatDuration(row.empty_time_seconds) }}</template>
            </el-table-column>
            <el-table-column label="空载率" width="80" align="right">
              <template #default="{ row }">{{ rateText(row.empty_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="handoff_count" label="交接" width="70" align="right" />
            <el-table-column label="利用率" width="85" align="right">
              <template #default="{ row }">{{ formatPercent(row.utilization_rate) }}</template>
            </el-table-column>
          </el-table>
          <div class="agg-line">
            <span>总距离 {{ formatDistance(analysis.ugv.total_distance_m) }}</span>
            <span>总冲突 {{ analysis.ugv.total_conflict_count }}</span>
            <span>平均利用率 {{ formatPercent(analysis.ugv.average_utilization_rate) }}</span>
          </div>
        </el-tab-pane>

        <!-- 空地协同 -->
        <el-tab-pane label="空地协同指标">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="交接总次数">{{ analysis.collaboration.handoff_count }}</el-descriptions-item>
            <el-descriptions-item label="完成交接次数">{{ analysis.collaboration.completed_handoff_count }}</el-descriptions-item>
            <el-descriptions-item label="交接等待总时长">
              {{ formatDuration(analysis.collaboration.total_handoff_waiting_seconds) }}
            </el-descriptions-item>
            <el-descriptions-item label="平均交接等待">
              {{ formatDuration(analysis.collaboration.average_handoff_waiting_seconds) }}
            </el-descriptions-item>
            <el-descriptions-item label="平均同步误差">
              {{ analysis.collaboration.average_synchronization_error_seconds.toFixed(1) }}s
            </el-descriptions-item>
            <el-descriptions-item label="协同完成率">
              {{ formatPercent(analysis.collaboration.coordination_completion_rate) }}
            </el-descriptions-item>
          </el-descriptions>
        </el-tab-pane>

        <!-- 安全与避碰 -->
        <el-tab-pane label="安全与避碰">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item v-for="m in safetyMetrics" :key="m.label" :label="m.label">
              {{ m.value }}
            </el-descriptions-item>
          </el-descriptions>
          <el-alert
            v-if="totalPredictedConflict === 0"
            title="本次运行未预测到动态冲突（避碰模式为 off，或场景内车辆间距始终满足安全间隔）"
            type="info"
            :closable="false"
            style="margin-top:10px"
          />
        </el-tab-pane>

        <!-- 算法 -->
        <el-tab-pane label="算法调用统计">
          <div class="agg-line">
            <span>重规划次数 {{ analysis.algorithm_replan_count }}</span>
          </div>
          <el-table :data="analysis.algorithms" size="small" border>
            <el-table-column prop="category" label="类别" width="110" />
            <el-table-column prop="name" label="算法" min-width="130" />
            <el-table-column prop="version" label="版本" width="80" />
            <el-table-column prop="call_count" label="调用次数" width="85" align="right" />
            <el-table-column prop="success_count" label="成功" width="70" align="right" />
            <el-table-column prop="failure_count" label="失败" width="70" align="right" />
            <el-table-column label="平均耗时" width="95" align="right">
              <template #default="{ row }">{{ row.average_duration_ms.toFixed(1) }} ms</template>
            </el-table-column>
            <el-table-column prop="replan_count" label="重规划" width="75" align="right" />
          </el-table>
          <template v-if="customAlgorithmMetrics.length">
            <div class="section-title">自定义算法指标</div>
            <el-table :data="customAlgorithmMetrics" size="small" border>
              <el-table-column prop="name" label="指标" min-width="220" />
              <el-table-column label="值（整次运行求和）" width="180" align="right">
                <template #default="{ row }">{{ formatMetricValue(row.value) }}</template>
              </el-table-column>
            </el-table>
          </template>
        </el-tab-pane>
      </el-tabs>
    </div>

    <el-empty v-if="!loading && !analysis" description="暂无分析结果" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  formatDistance,
  formatDuration,
  formatPercent,
  formatSimulationTime,
  formatSpeed,
  sumMetric,
} from '@/utils/format';
import type { RunAnalysis, RunMetric } from '@/types/index';

const props = withDefaults(
  defineProps<{ analysis: RunAnalysis | null; loading: boolean; metrics?: RunMetric[] }>(),
  { metrics: () => [] },
);

const elapsedSeconds = computed(() => props.analysis?.summary.elapsed_simulation_time_seconds ?? 0);

const summaryCards = computed(() => {
  const s = props.analysis?.summary;
  if (!s) return [];
  const throughput =
    s.elapsed_simulation_time_seconds > 0
      ? (s.completed_order_count / s.elapsed_simulation_time_seconds) * 3600
      : 0;
  const avgSpeed =
    s.elapsed_simulation_time_seconds > 0
      ? s.total_transport_distance_m / s.elapsed_simulation_time_seconds
      : 0;
  const totalConflict =
    (props.analysis?.uav.total_conflict_count ?? 0) + (props.analysis?.ugv.total_conflict_count ?? 0);
  const handoffCount = props.analysis?.collaboration.handoff_count ?? 0;
  return [
    { label: '订单总数', value: String(s.order_count), color: '#409EFF' },
    { label: '完成订单', value: String(s.completed_order_count), color: '#67C23A' },
    { label: '完成率', value: formatPercent(s.completion_rate), color: '#67C23A' },
    { label: '平均配送时长', value: formatDuration(s.average_delivery_time_seconds), color: '#E6A23C' },
    { label: '总运输距离', value: formatDistance(s.total_transport_distance_m), color: '#F56C6C' },
    { label: '吞吐量', value: `${throughput.toFixed(2)} 单/h`, color: '#909399' },
    { label: '平均运输速度', value: formatSpeed(avgSpeed), color: '#909399' },
    { label: '总冲突次数', value: String(totalConflict), color: '#F56C6C' },
    { label: '空地交接', value: String(handoffCount), color: '#E6A23C' },
    { label: '仿真时长', value: formatSimulationTime(s.elapsed_simulation_time_seconds), color: '#909399' },
  ];
});

const safetyMetrics = computed(() => [
  { label: '预测冲突（UAV）', value: sumMetric(props.metrics, 'uav_predicted_conflict_count') },
  { label: '预测冲突（UGV）', value: sumMetric(props.metrics, 'ugv_predicted_conflict_count') },
  { label: '避碰干预（UAV）', value: sumMetric(props.metrics, 'uav_collision_prevention_count') },
  { label: '避碰干预（UGV）', value: sumMetric(props.metrics, 'ugv_collision_prevention_count') },
  { label: '悬停让行（UAV）', value: sumMetric(props.metrics, 'uav_yield_count') },
  { label: '让行（UGV）', value: sumMetric(props.metrics, 'ugv_yield_count') },
  { label: '重规划（UGV）', value: sumMetric(props.metrics, 'ugv_reroute_count') },
  { label: '冲突总数', value: sumMetric(props.metrics, 'conflict_count') },
]);

const totalPredictedConflict = computed(
  () =>
    sumMetric(props.metrics, 'uav_predicted_conflict_count') +
    sumMetric(props.metrics, 'ugv_predicted_conflict_count'),
);

const customAlgorithmMetrics = computed(() => {
  const map = new Map<string, number>();
  for (const item of props.metrics) {
    if (item.name.startsWith('algorithm.')) {
      const key = item.name.slice('algorithm.'.length);
      map.set(key, (map.get(key) ?? 0) + item.value);
    }
  }
  return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
});

function speedText(distanceM: number, utilizationRate: number): string {
  if (elapsedSeconds.value <= 0 || utilizationRate <= 0) return '—';
  const busySeconds = utilizationRate * elapsedSeconds.value;
  if (busySeconds <= 0) return '—';
  return formatSpeed(distanceM / busySeconds);
}

function rateText(seconds: number): string {
  if (elapsedSeconds.value <= 0) return '—';
  return formatPercent(seconds / elapsedSeconds.value);
}

function formatMetricValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}
</script>

<style scoped>
.analysis-overview{min-height:200px}
.summary-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.metric-card{text-align:center}
.metric-value{font-size:22px;font-weight:700}
.metric-label{font-size:12px;color:#909399;margin-top:4px}
.detail-tabs{margin-top:8px}
.agg-line{display:flex;gap:20px;flex-wrap:wrap;padding:8px 4px;font-size:13px;color:#606266}
.section-title{font-size:13px;font-weight:600;color:#303133;margin:12px 0 6px}
</style>
