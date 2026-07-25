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
  background: #1a1a2e;
  border-bottom: 1px solid #16213e;
}

.app-body {
  height: calc(100vh - 56px);
}

.app-sidebar {
  background: #16213e;
  border-right: 1px solid #0f3460;
  overflow-y: auto;
}

.app-main {
  background: #0a0a1a;
  padding: 0;
  overflow: auto;
}
</style>
