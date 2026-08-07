<template>
  <div class="airspace-config-page">
    <!-- 子 Tab 切换 -->
    <div class="sub-tab-bar">
      <el-tabs v-model="activeTab" class="airspace-tabs">
        <el-tab-pane label="高度层定义" name="layers" />
        <el-tab-pane label="起降通道" name="channels" />
        <el-tab-pane label="层间切换" name="transitions" />
      </el-tabs>
      <div class="scenario-selector">
        <el-select
          v-model="selectedScenarioId"
          placeholder="选择场景..."
          size="small"
          style="width: 200px"
          clearable
          @change="onScenarioChange"
        >
          <el-option
            v-for="s in scenarioList"
            :key="s.id"
            :label="s.name"
            :value="s.id"
          />
        </el-select>
        <el-tag v-if="!selectedScenarioId" size="small" type="info" effect="plain">
          请先选择场景
        </el-tag>
      </div>
    </div>

    <!-- 子 Tab 内容 -->
    <div class="sub-tab-content">
      <AirspaceLayers
        v-if="activeTab === 'layers'"
        :scenario-id="selectedScenarioId"
      />
      <VerticalChannels
        v-else-if="activeTab === 'channels'"
        :scenario-id="selectedScenarioId"
      />
      <LayerTransitions
        v-else-if="activeTab === 'transitions'"
        :scenario-id="selectedScenarioId"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { getScenarios } from '@/api/index';
import { unwrapPaginatedItems } from '@/utils/api';
import type { ScenarioPackage } from '@/types/index';
import AirspaceLayers from './AirspaceLayers.vue';
import VerticalChannels from './VerticalChannels.vue';
import LayerTransitions from './LayerTransitions.vue';

const activeTab = ref('layers');
const selectedScenarioId = ref<string>('');
const scenarioList = ref<ScenarioPackage[]>([]);

async function loadScenarios(){try{const res=await getScenarios({page:1,page_size:50});scenarioList.value=unwrapPaginatedItems<ScenarioPackage>(res.data)}catch{scenarioList.value=[]}}

function onScenarioChange() {
  // 切换场景时子组件通过 watch :scenarioId 自动刷新
}

onMounted(() => {
  loadScenarios();
});
</script>

<style scoped>
.airspace-config-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.sub-tab-bar {
  flex-shrink: 0;
  padding: 0 16px;
  background: #fafbfc;
  border-bottom: 1px solid #e8e8e8;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.airspace-tabs {
  --el-tabs-header-height: 36px;
}
.airspace-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}
.airspace-tabs :deep(.el-tabs__item) {
  color: #606266;
  font-size: 13px;
  height: 36px;
  line-height: 36px;
}
.airspace-tabs :deep(.el-tabs__item.is-active) {
  color: #409EFF;
}

.scenario-selector {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sub-tab-content {
  flex: 1;
  overflow: auto;
  padding: 16px;
}

.placeholder-panel {
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
}
</style>
