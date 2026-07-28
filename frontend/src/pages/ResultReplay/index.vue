<template>
  <div class="page-placeholder">
    <el-icon :size="48" color="#409EFF">
      <VideoPlay />
    </el-icon>
    <h2>结果回放</h2>
    <p>时间轴播放器、轨迹回放、事件日志、指标图表、结果导出 — 第 7-8 周实现</p>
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
