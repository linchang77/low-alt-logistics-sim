<template>
  <div class="control-bar">
    <el-button size="small" type="info" :disabled="!canPrepare" @click="$emit('prepare', randomSeed, stepSeconds, speedMultiplier, autoRun, buildSafetyConfig())">▶ 准备</el-button>
    <el-button size="small" type="primary" :disabled="!canStart" @click="$emit('start')">▶ 启动</el-button>
    <el-button size="small" type="warning" :disabled="!canPause" @click="$emit('pause')">⏸ 暂停</el-button>
    <el-button size="small" :disabled="!canTick" @click="$emit('tick')" :loading="ticking">▶▶ 单步</el-button>
    <el-button size="small" type="success" :disabled="!canStop" @click="$emit('stop')">⏹ 停止</el-button>
    <el-button size="small" type="danger" :disabled="!canReset" @click="$emit('reset')">↻ 重置</el-button>
    <el-divider direction="vertical" />
    <span class="step-label">步长</span>
    <el-input-number v-model="stepSeconds" :min="1" :max="300" size="small" style="width:100px" :disabled="!canPrepare" />
    <span class="step-label">秒</span>
    <el-divider direction="vertical" />
    <span class="step-label">倍速</span>
    <el-input-number v-model="speedMultiplier" :min="1" :max="100" :step="1" size="small" style="width:90px" />
    <span class="step-label">×</span>
    <el-divider direction="vertical" />
    <span class="seed-label">种子</span>
    <el-input-number v-model="randomSeed" :min="0" :step="1" size="small" style="width:100px" :disabled="!canPrepare" />
    <el-divider direction="vertical" />
    <span class="step-label">自动运行</span>
    <el-switch v-model="autoRun" size="small" :disabled="!canPrepare" />
    <el-divider direction="vertical" />
    <span class="step-label">安全模式</span>
    <el-radio-group v-model="trafficSafetyMode" size="small" :disabled="!canPrepare">
      <el-radio-button value="enforce">安全托管</el-radio-button>
      <el-radio-button value="audit">只审计</el-radio-button>
      <el-radio-button value="off">关闭预测</el-radio-button>
    </el-radio-group>
    <el-popover placement="bottom" :width="320" trigger="click">
      <template #reference>
        <el-button size="small" text type="primary" :disabled="!canPrepare">高级避碰参数</el-button>
      </template>
      <div class="adv-collision">
        <el-switch v-model="useAdvancedParams" size="small" active-text="自定义高级避碰参数" />
        <div v-if="useAdvancedParams" class="adv-grid">
          <div class="adv-group">
            <div class="adv-title">UAV</div>
            <label>最小间距(m)<el-input-number v-model="uavMinSeparation" :min="0.1" :step="1" size="small" style="width:90px" /></label>
            <label>反应时间(s)<el-input-number v-model="uavReactionTime" :min="0" :step="0.1" size="small" style="width:90px" /></label>
            <label>减速度(m/s²)<el-input-number v-model="uavDeceleration" :min="0.1" :step="0.5" size="small" style="width:90px" /></label>
          </div>
          <div class="adv-group">
            <div class="adv-title">UGV</div>
            <label>最小间距(m)<el-input-number v-model="ugvMinGap" :min="0.1" :step="0.5" size="small" style="width:90px" /></label>
            <label>反应时间(s)<el-input-number v-model="ugvReactionTime" :min="0" :step="0.1" size="small" style="width:90px" /></label>
            <label>减速度(m/s²)<el-input-number v-model="ugvDeceleration" :min="0.1" :step="0.5" size="small" style="width:90px" /></label>
          </div>
        </div>
        <div class="adv-actions">
          <el-button size="small" @click="resetAdvanced">恢复默认值</el-button>
        </div>
      </div>
    </el-popover>
    <el-divider direction="vertical" />
    <el-tag :type="statusTagType" size="small" effect="dark">{{ statusLabel }}</el-tag>
    <span class="sim-time">{{ simulationTime }}</span>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { SimulationStatus, TrafficSafetyMode, TrafficSafetyConfig } from '@/types/index';

const props = defineProps<{ status: SimulationStatus; simulationTime: string; ticking: boolean }>();
defineEmits<{
  prepare: [randomSeed: number, stepSeconds: number, speedMultiplier: number, autoRun: boolean, safetyConfig: TrafficSafetyConfig];
  start: [];
  pause: [];
  tick: [];
  stop: [];
  reset: [];
}>();

const randomSeed = ref(7);
// 后端 tick 间隔 = step_seconds / speed_multiplier（约 0.2 秒一跳），
// 与状态轮询频率（VITE_SIM_REFRESH_RATE，默认 5Hz）对齐，画面移动才连贯
const stepSeconds = ref(3);
const speedMultiplier = ref(15);
const autoRun = ref(true);

// ===== 动态安全模式（v1.5）=====
const trafficSafetyMode = ref<TrafficSafetyMode>('enforce');
const useAdvancedParams = ref(false);
const uavMinSeparation = ref(10);
const uavReactionTime = ref(0.5);
const uavDeceleration = ref(6);
const ugvMinGap = ref(2.5);
const ugvReactionTime = ref(1);
const ugvDeceleration = ref(4.5);

function resetAdvanced() {
  uavMinSeparation.value = 10;
  uavReactionTime.value = 0.5;
  uavDeceleration.value = 6;
  ugvMinGap.value = 2.5;
  ugvReactionTime.value = 1;
  ugvDeceleration.value = 4.5;
}

/** 组装安全配置：模式始终发送；高级参数仅在开启自定义后发送 */
function buildSafetyConfig(): TrafficSafetyConfig {
  const cfg: TrafficSafetyConfig = { traffic_safety_mode: trafficSafetyMode.value };
  if (useAdvancedParams.value) {
    cfg.uav_min_separation_m = uavMinSeparation.value;
    cfg.uav_reaction_time_s = uavReactionTime.value;
    cfg.uav_deceleration_mps2 = uavDeceleration.value;
    cfg.ugv_min_gap_m = ugvMinGap.value;
    cfg.ugv_reaction_time_s = ugvReactionTime.value;
    cfg.ugv_deceleration_mps2 = ugvDeceleration.value;
  }
  return cfg;
}

const statusLabels: Record<SimulationStatus, string> = {
  created: '已创建', ready: '就绪', running: '运行中', paused: '已暂停',
  completed: '已完成', stopped: '已停止', failed: '失败', cancelled: '已取消',
};
const statusLabel = computed(() => (props.status ? statusLabels[props.status] || props.status : '未知'));
const statusTagType = computed(() =>
  props.status === 'running' ? 'success' : props.status === 'paused' ? 'warning' : props.status === 'failed' ? 'danger' : props.status === 'completed' || props.status === 'stopped' || props.status === 'cancelled' ? 'info' : '',
);

const canPrepare = computed(() => props.status === 'created');
const canStart = computed(() => props.status === 'ready' || props.status === 'paused');
const canPause = computed(() => props.status === 'running');
const canTick = computed(() => props.status === 'running' && !props.ticking);
const canStop = computed(() => props.status === 'running' || props.status === 'paused');
/** 后端 /stop 的终态是 stopped（不是 completed），漏掉它会导致停止后「重置」按钮一直灰着 */
const canReset = computed(() => props.status === 'completed' || props.status === 'stopped' || props.status === 'failed' || props.status === 'cancelled');
</script>

<style scoped>
.control-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.step-label,.seed-label{font-size:12px;color:#606266}
.sim-time{font-family:monospace;font-size:14px;font-weight:700;color:#303133;margin-left:8px}
.adv-collision{display:flex;flex-direction:column;gap:10px}
.adv-grid{display:flex;gap:16px}
.adv-group{display:flex;flex-direction:column;gap:6px;flex:1}
.adv-title{font-size:13px;font-weight:700;color:#303133}
.adv-group label{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#606266;gap:6px}
.adv-actions{display:flex;justify-content:flex-end}
</style>
