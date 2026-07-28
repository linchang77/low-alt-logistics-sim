<template>
  <el-container class="app-layout">
    <el-header class="app-header" height="56px">
      <AppHeader />
    </el-header>
    <el-container class="app-body">
      <el-aside class="app-sidebar" width="220px">
        <AppSidebar />
      </el-aside>
      <el-main class="app-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup lang="ts">
import AppHeader from './AppHeader.vue';
import AppSidebar from './AppSidebar.vue';
</script>

<style scoped>
.app-layout {
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

.app-header {
  padding: 0;
  background: #e8f4fd;
  border-bottom: 1px solid #d4e8f5;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
}

.app-body {
  height: calc(100vh - 56px);
}

.app-sidebar {
  background: #e8f4fd;
  border-right: 1px solid #d4e8f5;
  overflow-y: auto;
}

.app-main {
  background: #e8f4fd;
  padding: 0;
  overflow: auto;
}
</style>
