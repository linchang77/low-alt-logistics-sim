<template>
  <div class="status-panel">
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.active_uav_count ?? 0}}</div>
      <div class="mc-label">在线 UAV</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.active_ugv_count ?? 0}}</div>
      <div class="mc-label">在线 UGV</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{((simStore.metrics.completion_rate ?? 0) * 100).toFixed(0)}}%</div>
      <div class="mc-label">订单完成率</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.conflict_count ?? 0}}</div>
      <div class="mc-label">冲突次数</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.total_orders ?? 0}}</div>
      <div class="mc-label">总订单数</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.completed_orders ?? 0}}</div>
      <div class="mc-label">已完成</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.handoff_success_rate != null ? (simStore.metrics.handoff_success_rate * 100).toFixed(0) + '%' : '—'}}</div>
      <div class="mc-label">交接成功率</div>
    </div>
    <div class="metric-card">
      <div class="mc-value">{{simStore.metrics.delivery_latency_seconds != null ? (simStore.metrics.delivery_latency_seconds / 60).toFixed(1) + 'min' : '—'}}</div>
      <div class="mc-label">平均配送时</div>
    </div>
    <div v-if="layerOccupancy.length" class="layer-occupancy">
      <h5>高度层占用</h5>
      <div v-for="lo in layerOccupancy" :key="lo.layerId" class="lo-row">
        <span class="lo-name">{{lo.layerId}}:</span>
        <el-progress :percentage="lo.percent" :stroke-width="8" :show-text="true" :color="lo.color" style="flex:1" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useSimulationStore } from '@stores/index';

const simStore=useSimulationStore();

const layerOccupancy=computed(()=>{
  const occ=simStore.metrics?.layer_occupancy;
  if(!occ)return[];
  const colors=['#409EFF','#67C23A','#E6A23C','#F56C6C','#909399'];
  return Object.entries(occ).map(([layerId,val],i)=>({layerId,percent:Math.round((val as number)*100),color:colors[i%colors.length]}));
});
</script>

<style scoped>
.status-panel{display:flex;flex-wrap:wrap;gap:8px}
.metric-card{flex:1;min-width:90px;text-align:center;padding:8px 6px;background:#fff;border:1px solid #e8e8e8;border-radius:6px}
.mc-value{font-size:22px;font-weight:700;color:#303133}
.mc-label{font-size:11px;color:#909399;margin-top:2px}
.layer-occupancy{width:100%}
.layer-occupancy h5{margin:8px 0 4px;font-size:13px}
.lo-row{display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:12px}
.lo-name{font-family:monospace;min-width:28px}
</style>
