<template>
  <div class="algo-exp">
    <div class="algo-exp__toolbar">
      <span class="algo-exp__label">当前场景：</span>
      <el-select
        v-model="scenarioId"
        placeholder="请选择场景"
        filterable
        :loading="loading"
        style="width: 320px"
      >
        <el-option v-for="s in scenarios" :key="s.id" :label="s.name" :value="s.id" />
      </el-select>
      <el-button :icon="Refresh" circle title="刷新场景列表" @click="loadScenarios" />
      <span v-if="!scenarioId && !loading" class="algo-exp__hint">
        请先在「场景配置」中创建并发布一个场景
      </span>
    </div>

    <el-tabs v-model="activeTab" class="algo-exp__tabs">
      <el-tab-pane label="我的算法" name="catalog">
        <ExperimentPanel v-if="scenarioId" ref="experimentRef" :scenario-id="scenarioId" />
        <el-empty v-else description="请先选择场景" />
      </el-tab-pane>

      <el-tab-pane label="新建算法" name="mine" lazy>
        <MyAlgorithmsPanel :scenario-id="scenarioId" @config-changed="onConfigChanged" />
      </el-tab-pane>

      <el-tab-pane label="诊断记录" name="diagnostics" lazy>
        <DiagnosticsPanel :scenario-id="scenarioId" />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import { getScenarios } from '@/api/index';
import { unwrapPaginatedItems } from '@/utils/api';
import { useScenarioStore } from '@/stores/scenarioStore';
import type { ScenarioPackage } from '@/types/index';
import ExperimentPanel from './ExperimentPanel.vue';
import MyAlgorithmsPanel from './MyAlgorithmsPanel.vue';
import DiagnosticsPanel from './DiagnosticsPanel.vue';

const scenarioStore = useScenarioStore();

const scenarios = ref<ScenarioPackage[]>([]);
const scenarioId = ref<string | null>(null);
const activeTab = ref('catalog');
const loading = ref(false);
const experimentRef = ref<InstanceType<typeof ExperimentPanel> | null>(null);

async function loadScenarios() {
  loading.value = true;
  try {
    const res = await getScenarios();
    scenarios.value = unwrapPaginatedItems<ScenarioPackage>(res.data);

    if (!scenarioId.value && scenarios.value.length > 0) {
      const prefer = scenarioStore.currentScenario?.id;
      if (prefer && scenarios.value.some((s) => s.id === prefer)) {
        scenarioId.value = prefer;
      } else {
        scenarioId.value = scenarios.value[0].id;
      }
    }
  } finally {
    loading.value = false;
  }
}

// 切回「我的算法」Tab 时刷新算法目录与场景算法配置，同步「新建算法」里新建/删除/配置的变更
watch(activeTab, (tab) => {
  if (tab === 'catalog') {
    experimentRef.value?.loadCatalog();
    experimentRef.value?.loadConfigs();
  }
});

// 「新建算法」里配置进场景 / 删除算法后，立即刷新「我的算法」页的场景算法配置
function onConfigChanged() {
  experimentRef.value?.loadConfigs();
}

onMounted(loadScenarios);
</script>

<style scoped>
.algo-exp {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px;
  box-sizing: border-box;
}
.algo-exp__toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.algo-exp__label {
  font-weight: 600;
  color: #303133;
}
.algo-exp__hint {
  font-size: 12px;
  color: #e6a23c;
}
.algo-exp__tabs {
  flex: 1;
  min-height: 0;
}
.algo-exp__tabs :deep(.el-tabs__content) {
  height: calc(100% - 40px);
  overflow: auto;
}
</style>
