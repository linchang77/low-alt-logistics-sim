<template>
  <div class="page-placeholder">
    <el-icon :size="48" color="#409EFF">
      <MapLocation />
    </el-icon>
    <h2>场景配置</h2>
    <p>地图编辑、模板生成、导入导出 — 第 2 周实现</p>
  </div>
</template>

<script setup lang="ts">
</script>

<style scoped>
.page-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #a0a0b8;
}
.page-placeholder h2 {
  margin: 16px 0 8px;
  color: #e0e0e0;
}
.page-placeholder p {
  font-size: 14px;
}
</style>
