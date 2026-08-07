<template>
  <div class="event-panel">
    <div class="ep-header">
      <h5>事件日志</h5>
      <el-select v-model="filter" size="small" style="width:120px" clearable placeholder="全部类型">
        <el-option v-for="g in eventGroups" :key="g.value" :label="g.label" :value="g.value" />
      </el-select>
    </div>
    <div class="event-list" ref="listRef">
      <div v-for="ev in filteredEvents" :key="ev.id" class="event-item" :class="'sev-'+ev.severity" @click="$emit('select',ev)">
        <span class="ev-time">{{fmtTime(ev.simulation_time||ev.timestamp)}}</span>
        <span class="ev-dot" :style="{background:sevColor(ev.severity)}"></span>
        <span class="ev-type">{{ev.type}}</span>
        <span class="ev-desc">{{ev.description||(ev.payload?.message)||''}}</span>
      </div>
      <div v-if="filteredEvents.length===0" class="no-events">暂无事件</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { SimulationEvent } from '@/types/index';

const props=defineProps<{events:SimulationEvent[]}>();
defineEmits<{select:[ev:SimulationEvent]}>();
const filter=ref('');
const listRef=ref<HTMLElement>();

const eventGroups=[{value:'safety',label:'安全事件'},{value:'airspace',label:'空域事件'},{value:'handoff',label:'交接事件'},{value:'route',label:'路径事件'},{value:'order',label:'订单事件'},{value:'task',label:'任务事件'}];

const filteredEvents=computed(()=>{
  let arr=[...props.events].reverse();
  if(filter.value)arr=arr.filter(e=>e.type.startsWith(filter.value));
  return arr.slice(0,200);
});

function fmtTime(t:string):string{if(!t)return'';try{const d=new Date(t);return d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}catch{return t.slice(0,8)}}
function sevColor(s:string):string{const m:Record<string,string>={info:'#409EFF',warning:'#E6A23C',error:'#F56C6C',critical:'#FF0000'};return m[s]||'#909399'}
</script>

<style scoped>
.event-panel{height:100%;display:flex;flex-direction:column}
.ep-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
.ep-header h5{margin:0;font-size:13px}
.event-list{flex:1;overflow-y:auto;font-size:12px}
.event-item{display:flex;align-items:center;gap:6px;padding:3px 6px;cursor:pointer;border-bottom:1px solid #f5f5f5}
.event-item:hover{background:#f0f7ff}
.event-item.sev-error{background:#fff3f3}.event-item.sev-error:hover{background:#ffe8e8}
.event-item.sev-critical{background:#fff0f0}.event-item.sev-critical:hover{background:#ffe0e0}
.ev-time{font-family:monospace;color:#909399;min-width:64px}
.ev-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.ev-type{font-family:monospace;font-size:11px;color:#606266;min-width:70px}
.ev-desc{color:#303133;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.no-events{text-align:center;color:#909399;padding:16px}
</style>
