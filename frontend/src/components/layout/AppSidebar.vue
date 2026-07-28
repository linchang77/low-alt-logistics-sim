<template>
  <div class="sidebar-wrapper">
    <el-menu
      :default-active="activeRoute"
      :router="true"
      background-color="#e8f4fd"
      text-color="#4a6a8a"
      active-text-color="#409EFF"
      class="sidebar-menu"
    >
      <el-menu-item index="/scenario-config">
        <el-icon><MapLocation /></el-icon>
        <span>场景配置</span>
      </el-menu-item>
      <el-menu-item index="/simulation-console">
        <el-icon><Monitor /></el-icon>
        <span>仿真控制台</span>
      </el-menu-item>
      <el-menu-item index="/order-management">
        <el-icon><Document /></el-icon>
        <span>订单管理</span>
      </el-menu-item>
      <el-menu-item index="/vehicle-management">
        <el-icon><Van /></el-icon>
        <span>运力管理</span>
      </el-menu-item>
      <el-menu-item index="/algorithm-experiment">
        <el-icon><DataAnalysis /></el-icon>
        <span>算法实验</span>
      </el-menu-item>
      <el-menu-item index="/result-replay">
        <el-icon><VideoPlay /></el-icon>
        <span>结果回放</span>
      </el-menu-item>
    </el-menu>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();
const activeRoute = computed(() => route.path);
</script>

<style scoped>
.sidebar-wrapper {
  height: 100%;
  padding: 8px 0;
}

.sidebar-menu {
  border-right: none !important;
  height: 100%;
}

.sidebar-menu :deep(.el-menu-item) {
  font-size: 14px;
  height: 44px;
  line-height: 44px;
  margin: 2px 8px;
  border-radius: 6px;
}

.sidebar-menu :deep(.el-menu-item.is-active) {
  background-color: #c6e2f7 !important;
}

.sidebar-menu :deep(.el-menu-item:hover) {
  background-color: #d6eaf8 !important;
}

.sidebar-menu :deep(.el-menu-item .el-icon) {
  margin-right: 8px;
}
</style>
