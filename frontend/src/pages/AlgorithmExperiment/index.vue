<template>
  <div class="page-placeholder">
    <el-icon :size="48" color="#409EFF">
      <DataAnalysis />
    </el-icon>
    <h2>算法实验</h2>
    <p>算法列表、动态参数表单、结果对比、诊断面板 — 第 6 周实现</p>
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
  color: #909399;
  background: #e8f4fd;
}
.page-placeholder h2 {
  margin: 16px 0 8px;
  color: #303133;
}
.page-placeholder p {
  font-size: 14px;
}
</style>
