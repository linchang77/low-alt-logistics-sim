<template>
  <div class="scenario-config-page">
    <!-- Tab 切换 -->
    <div class="tab-bar">
      <el-tabs v-model="activeTab" class="config-tabs">
        <el-tab-pane label="模板生成" name="template" />
        <el-tab-pane label="手工编辑" name="editor" />
        <el-tab-pane label="场景管理" name="import" />
        <el-tab-pane label="空域配置" name="airspace" />
      </el-tabs>
    </div>

    <!-- Tab 内容 -->
    <div class="tab-content">
      <TemplateGenerate v-if="activeTab === 'template'" />
      <MapEditor v-else-if="activeTab === 'editor'" />
      <ImportExport v-else-if="activeTab === 'import'" />
      <AirspaceConfig v-else-if="activeTab === 'airspace'" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import TemplateGenerate from './TemplateGenerate.vue';
import MapEditor from './MapEditor.vue';
import ImportExport from './ImportExport.vue';
import AirspaceConfig from './AirspaceConfig.vue';

const activeTab = ref('template');
</script>

<style scoped>
.scenario-config-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.tab-bar {
  flex-shrink: 0;
  padding: 0 16px;
  background: #e8f4fd;
  border-bottom: 1px solid #d4e8f5;
}
.config-tabs {
  --el-tabs-header-height: 40px;
}
.config-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}
.config-tabs :deep(.el-tabs__item) {
  color: #606266;
  font-size: 14px;
  height: 40px;
  line-height: 40px;
}
.config-tabs :deep(.el-tabs__item.is-active) {
  color: #409EFF;
}
.config-tabs :deep(.el-tabs__active-bar) {
  background-color: #409EFF;
}
.config-tabs :deep(.el-tabs__nav-wrap::after) {
  background-color: #e4e7ed;
}
.tab-content {
  flex: 1;
  overflow: hidden;
}
</style>
