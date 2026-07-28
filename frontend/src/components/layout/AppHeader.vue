<template>
  <div class="app-header-content">
    <div class="header-left">
      <el-icon :size="24" color="#409EFF">
        <Position />
      </el-icon>
      <span class="header-title">{{ appTitle }}</span>
    </div>
    <div class="header-center" v-if="simStore.runId">
      <el-tag
        :type="statusTagType"
        size="small"
      >
        {{ statusLabel }}
      </el-tag>
    </div>
    <div class="header-right">
      <span class="sim-time" v-if="simulationTime !== '00:00:00'">
        <el-icon><Clock /></el-icon>
        {{ simulationTime }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useSimulationStore } from '@stores/index';

const appTitle = import.meta.env.VITE_APP_TITLE || '低空物流仿真平台';

const simStore = useSimulationStore();
const simulationTime = computed(() => simStore.simulationTime);
const statusLabel = computed(() => {
  const map: Record<string, string> = {
    created: '已创建',
    ready: '就绪',
    running: '运行中',
    paused: '已暂停',
    completed: '已完成',
    failed: '失败',
    cancelled: '已取消',
  };
  return map[simStore.status] || simStore.status;
});
const statusTagType = computed(() => {
  const map: Record<string, string> = {
    created: 'info',
    ready: '',
    running: 'success',
    paused: 'warning',
    completed: '',
    failed: 'danger',
    cancelled: 'info',
  };
  return map[simStore.status] || 'info';
});
</script>

<style scoped>
.app-header-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 100%;
  padding: 0 20px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-title {
  font-size: 18px;
  font-weight: 600;
  color: #303133;
  letter-spacing: 1px;
}

.header-center {
  display: flex;
  align-items: center;
}

.header-right {
  display: flex;
  align-items: center;
  color: #909399;
  font-size: 14px;
}

.sim-time {
  display: flex;
  align-items: center;
  gap: 4px;
  font-family: 'Courier New', monospace;
}
</style>
