<template>
  <div class="control-bar">
    <el-button size="small" type="info" :disabled="!canPrepare" @click="$emit('prepare',randomSeed,stepSeconds,speedMultiplier,autoRun)">▶ 准备</el-button>
    <el-button size="small" type="primary" :disabled="!canStart" @click="$emit('start')">▶ 启动</el-button>
    <el-button size="small" type="warning" :disabled="!canPause" @click="$emit('pause')">⏸ 暂停</el-button>
    <el-button size="small" :disabled="!canTick" @click="$emit('tick',stepSeconds)" :loading="ticking">▶▶ 单步</el-button>
    <el-button size="small" type="success" :disabled="!canComplete" @click="$emit('complete')">⏹ 完成</el-button>
    <el-button size="small" type="danger" :disabled="!canReset" @click="$emit('reset')">↻ 重置</el-button>
    <el-divider direction="vertical" />
    <span class="step-label">步长</span>
    <el-input-number v-model="stepSeconds" :min="1" :max="300" size="small" style="width:100px" />
    <span class="step-label">秒</span>
    <el-divider direction="vertical" />
    <span class="step-label">倍速</span>
    <el-input-number v-model="speedMultiplier" :min="1" :max="100" :step="1" size="small" style="width:90px" />
    <span class="step-label">×</span>
    <el-divider direction="vertical" />
    <span class="seed-label">种子</span>
    <el-input-number v-model="randomSeed" :min="0" :step="1" size="small" style="width:100px" />
    <el-divider direction="vertical" />
    <span class="step-label">自动运行</span>
    <el-switch v-model="autoRun" size="small" :disabled="!canPrepare" />
    <el-divider direction="vertical" />
    <el-tag :type="statusTagType" size="small" effect="dark">{{statusLabel}}</el-tag>
    <span class="sim-time">{{simulationTime}}</span>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { SimulationStatus } from '@/types/index';

const props=defineProps<{status:SimulationStatus;simulationTime:string;ticking:boolean}>();
defineEmits<{prepare:[randomSeed:number,stepSeconds:number,speedMultiplier:number,autoRun:boolean];start:[];pause:[];tick:[stepSeconds:number];complete:[];reset:[]}>();
const randomSeed=ref(7);
const stepSeconds=ref(30);
const speedMultiplier=ref(10);
const autoRun=ref(true);

const statusLabels:Record<SimulationStatus,string>={created:'已创建',ready:'就绪',running:'运行中',paused:'已暂停',completed:'已完成',failed:'失败',cancelled:'已取消'};
const statusLabel=computed(()=>props.status?statusLabels[props.status]||props.status:'未知');
const statusTagType=computed(()=>props.status==='running'?'success':props.status==='paused'?'warning':props.status==='completed'?'info':props.status==='failed'?'danger':'');

const canPrepare=computed(()=>props.status==='created');
const canStart=computed(()=>props.status==='ready'||props.status==='paused');
const canPause=computed(()=>props.status==='running');
const canTick=computed(()=>props.status==='running'&&!props.ticking);
const canComplete=computed(()=>props.status==='running'||props.status==='paused');
const canReset=computed(()=>props.status==='completed'||props.status==='failed'||props.status==='cancelled');
</script>

<style scoped>
.control-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.step-label,.seed-label{font-size:12px;color:#606266}
.sim-time{font-family:monospace;font-size:14px;font-weight:700;color:#303133;margin-left:8px}
</style>
