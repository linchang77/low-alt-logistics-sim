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
            <el-table-column prop="name" label="载具" min-width="120" />
            <el-table-column prop="vehicle_type" label="类型" width="70" />
            <el-table-column label="行驶距离" width="120" align="right">
              <template #default="{ row }">{{ formatDistance(row.distance_m) }}</template>
            </el-table-column>
            <el-table-column label="等待时长" width="110" align="right">
              <template #default="{ row }">{{ formatDuration(row.waiting_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="conflict_count" label="冲突次数" width="90" align="right" />
            <el-table-column label="空载时长" width="110" align="right">
              <template #default="{ row }">{{ formatDuration(row.empty_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="handoff_count" label="交接次数" width="90" align="right" />
            <el-table-column label="利用率" width="100" align="right">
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
            <el-table-column prop="name" label="载具" min-width="120" />
            <el-table-column prop="vehicle_type" label="类型" width="70" />
            <el-table-column label="行驶距离" width="120" align="right">
              <template #default="{ row }">{{ formatDistance(row.distance_m) }}</template>
            </el-table-column>
            <el-table-column label="等待时长" width="110" align="right">
              <template #default="{ row }">{{ formatDuration(row.waiting_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="conflict_count" label="冲突次数" width="90" align="right" />
            <el-table-column label="空载时长" width="110" align="right">
              <template #default="{ row }">{{ formatDuration(row.empty_time_seconds) }}</template>
            </el-table-column>
            <el-table-column prop="handoff_count" label="交接次数" width="90" align="right" />
            <el-table-column label="利用率" width="100" align="right">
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

        <!-- 算法 -->
        <el-tab-pane label="算法调用统计">
          <div class="agg-line">
            <span>重规划次数 {{ analysis.algorithm_replan_count }}</span>
          </div>
          <el-table :data="analysis.algorithms" size="small" border>
            <el-table-column prop="category" label="类别" width="120" />
            <el-table-column prop="name" label="算法" min-width="140" />
            <el-table-column prop="version" label="版本" width="90" />
            <el-table-column prop="call_count" label="调用次数" width="90" align="right" />
            <el-table-column prop="success_count" label="成功" width="80" align="right" />
            <el-table-column prop="failure_count" label="失败" width="80" align="right" />
            <el-table-column label="平均耗时" width="100" align="right">
              <template #default="{ row }">{{ row.average_duration_ms.toFixed(1) }} ms</template>
            </el-table-column>
            <el-table-column prop="replan_count" label="重规划" width="80" align="right" />
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </div>

    <el-empty v-if="!loading && !analysis" description="暂无分析结果" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { formatDistance, formatDuration, formatPercent, formatSimulationTime } from '@/utils/format';
import type { RunAnalysis } from '@/types/index';

const props = defineProps<{ analysis: RunAnalysis | null; loading: boolean }>();

const summaryCards = computed(() => {
  const s = props.analysis?.summary;
  if (!s) return [];
  return [
    { label: '订单总数', value: String(s.order_count), color: '#409EFF' },
    { label: '完成订单', value: String(s.completed_order_count), color: '#67C23A' },
    { label: '完成率', value: formatPercent(s.completion_rate), color: '#67C23A' },
    { label: '平均配送时长', value: formatDuration(s.average_delivery_time_seconds), color: '#E6A23C' },
    { label: '总运输距离', value: formatDistance(s.total_transport_distance_m), color: '#F56C6C' },
    { label: '仿真时长', value: formatSimulationTime(s.elapsed_simulation_time_seconds), color: '#909399' },
  ];
});
</script>

<style scoped>
.analysis-overview{min-height:200px}
.summary-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.metric-card{text-align:center}
.metric-value{font-size:22px;font-weight:700}
.metric-label{font-size:12px;color:#909399;margin-top:4px}
.detail-tabs{margin-top:8px}
.agg-line{display:flex;gap:20px;flex-wrap:wrap;padding:8px 4px;font-size:13px;color:#606266}
</style>
