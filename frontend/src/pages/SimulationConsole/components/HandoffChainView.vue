<template>
  <div class="handoff-chain-view">
    <h5>协同链路 <el-tag v-if="groups.length" size="small">{{groups.length}} 个订单</el-tag></h5>
    <div v-for="grp in groups" :key="grp.orderId" class="chain-group">
      <div class="cg-header">
        <span>{{getOrderInfo(grp)}}</span>
        <el-tag size="small">{{modeLabel(grp.mode)}}</el-tag>
      </div>
      <!-- 链路步骤 -->
      <div class="chain-steps">
        <template v-for="(t,i) in grp.tasks" :key="t.id">
          <div class="cs-step" :class="'step-'+t.status">
            <div class="cs-kind">{{taskKindLabel(t.kind)}}</div>
            <div class="cs-vehicle">{{getVehicleName(t.kind==='handoff'?null:t.vehicle_id)}}</div>
            <el-tag size="small" :type="taskStatusType(t.status)">{{taskStatusLabel(t.status)}}</el-tag>
          </div>
          <span v-if="i<grp.tasks.length-1" class="cs-arrow">→</span>
        </template>
      </div>
      <!-- 交接详情 -->
      <div v-if="grp.handoffTask" class="handoff-detail">
        <div class="hd-header">交接详情 <el-tag size="small" :type="taskStatusType(grp.handoffTask.status)">{{taskStatusLabel(grp.handoffTask.status)}}</el-tag></div>
        <div class="hd-row">
          <span>发送方: {{getVehicleName(grp.handoffTask.properties?.first_vehicle_id as string)||'—'}}</span>
          <span>接收方: {{getVehicleName(grp.handoffTask.properties?.second_vehicle_id as string)||'—'}}</span>
        </div>
        <div class="hd-row" v-if="grp.handoffTask.properties?.waiting_seconds!=null">
          <span>等待时间: {{grp.handoffTask.properties.waiting_seconds}}s</span>
        </div>
        <div class="hd-row" v-if="grp.handoffTask.properties?.queue_position!=null">
          <span>排队位置: #{{grp.handoffTask.properties.queue_position}}</span>
        </div>
      </div>
    </div>
    <div v-if="groups.length===0" class="no-data">暂无协同任务</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useSimulationStore } from '@stores/index';
import type { DeliveryTask, Vehicle, Order } from '@/types/index';

const simStore=useSimulationStore();

interface TaskGroup{orderId:string;mode:string;tasks:DeliveryTask[];handoffTask:DeliveryTask|null}
const groups=computed<TaskGroup[]>(()=>{
  const map=new Map<string,DeliveryTask[]>();
  for(const t of simStore.tasks){const arr=map.get(t.order_id)||[];arr.push(t);map.set(t.order_id,arr)}
  return Array.from(map.entries()).map(([orderId,tasks])=>{
    tasks.sort((a,b)=>a.sequence-b.sequence);
    const handoff=tasks.find(t=>t.kind==='handoff')||null;
    const hasUgv=tasks.some(t=>t.kind==='ground_delivery');
    const hasUav=tasks.some(t=>t.kind==='air_delivery');
    const mode=hasUgv&&hasUav?'协同':hasUgv?'UGV':'UAV';
    return{orderId,mode,tasks,handoffTask:handoff};
  });
});

function getVehicleName(id:string|null|undefined):string{if(!id)return'—';const v=simStore.vehicles.find((x:Vehicle)=>x.id===id);return v?.name||id.slice(0,8)}
function getOrderInfo(g:TaskGroup):string{const o=simStore.orders.find((x:Order)=>x.id===g.orderId);return o?`${o.id.slice(0,10)}...`:`${g.orderId.slice(0,10)}...`}
function modeLabel(m:string):string{const d:Record<string,string>={协同:'空地协同',UGV:'UGV配送',UAV:'UAV配送'};return d[m]||m}
function taskKindLabel(k:string):string{const m:Record<string,string>={pickup:'取货',air_delivery:'空运',ground_delivery:'陆运',handoff:'交接',return:'返航'};return m[k]||k}
function taskStatusType(s:string):string{const m:Record<string,string>={pending:'info',in_progress:'warning',waiting:'warning',completed:'success',failed:'danger'};return m[s]||'info'}
function taskStatusLabel(s:string):string{const m:Record<string,string>={pending:'待执行',in_progress:'执行中',waiting:'等待中',completed:'已完成',failed:'失败'};return m[s]||s}
</script>

<style scoped>
.handoff-chain-view{padding:8px 0}
.handoff-chain-view h5{margin:0 0 8px;font-size:13px;display:flex;align-items:center;gap:6px}
.chain-group{border:1px solid #e8e8e8;border-radius:4px;margin-bottom:8px;overflow:hidden}
.cg-header{padding:4px 10px;background:#f5f7fa;font-size:12px;font-weight:600;display:flex;justify-content:space-between;align-items:center}
.chain-steps{display:flex;align-items:center;padding:8px 10px;gap:4px;flex-wrap:wrap}
.cs-step{padding:4px 8px;background:#fff;border:1px solid #d9d9d9;border-radius:4px;text-align:center;font-size:11px;min-width:60px}
.cs-step.step-completed{background:#f0fff0;border-color:#67C23A}.cs-step.step-in_progress{background:#f0f7ff;border-color:#409EFF}
.cs-step.step-waiting{background:#fffdf0;border-color:#E6A23C}.cs-step.step-failed{background:#fff0f0;border-color:#F56C6C}
.cs-kind{font-weight:600;color:#303133}.cs-vehicle{font-family:monospace;color:#909399;font-size:10px}
.cs-arrow{color:#c0c4cc;font-weight:700}
.handoff-detail{padding:6px 10px;background:#fffbeb;border-top:1px solid #fde68a;font-size:11px}
.hd-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;font-weight:600}
.hd-row{display:flex;gap:12px;color:#606266;margin-bottom:2px}
.no-data{text-align:center;color:#909399;font-size:13px;padding:16px}
</style>
