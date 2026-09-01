<template>
  <div class="export-panel">
    <el-alert
      title="导出运行结果产物文件（由后端生成）"
      type="info"
      :closable="false"
      show-icon
      style="margin-bottom:16px"
    />
    <div class="export-grid">
      <el-card
        v-for="item in artifacts"
        :key="item.artifact"
        shadow="hover"
        class="export-card"
      >
        <div class="export-icon">{{ item.icon }}</div>
        <div class="export-name">{{ item.name }}</div>
        <div class="export-desc">{{ item.desc }}</div>
        <el-button
          type="primary"
          size="small"
          :loading="downloading === item.artifact"
          @click="download(item)"
        >
          下载 {{ item.ext }}
        </el-button>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { ElMessage } from 'element-plus';
import { exportArtifact } from '@/api/index';
import type { ResultArtifact } from '@/types/index';

const props = defineProps<{ runId: string }>();

interface ArtifactItem {
  artifact: ResultArtifact;
  name: string;
  desc: string;
  ext: string;
  icon: string;
}

const artifacts: ArtifactItem[] = [
  { artifact: 'metrics.csv', name: '指标数据', desc: '逐 tick 指标记录', ext: '.csv', icon: '📊' },
  { artifact: 'config.json', name: '运行配置', desc: '本次运行的完整参数配置', ext: '.json', icon: '⚙️' },
  { artifact: 'events.csv', name: '事件日志', desc: '全部事件流水', ext: '.csv', icon: '📋' },
  { artifact: 'trajectories.csv', name: '轨迹数据', desc: '各载具轨迹采样点', ext: '.csv', icon: '🗺️' },
];

const downloading = ref<string>('');

async function download(item: ArtifactItem) {
  downloading.value = item.artifact;
  try {
    const blob = await exportArtifact(props.runId, item.artifact);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${props.runId.slice(0, 8)}-${item.artifact}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch {
    ElMessage.error(`导出 ${item.name} 失败`);
  } finally {
    downloading.value = '';
  }
}
</script>

<style scoped>
.export-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}
.export-card{text-align:center}
.export-icon{font-size:32px;line-height:1}
.export-name{font-size:15px;font-weight:600;margin-top:8px}
.export-desc{font-size:12px;color:#909399;margin:6px 0 12px}
</style>
