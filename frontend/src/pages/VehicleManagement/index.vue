<template>
  <div class="page-placeholder">
    <el-icon :size="48" color="#409EFF">
      <Van />
    </el-icon>
    <h2>运力管理</h2>
    <p>UAV/UGV 配置表格、能力参数编辑、状态展示 — 第 4 周实现</p>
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
