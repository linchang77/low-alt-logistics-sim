<template>
  <div class="layer-toggle-panel">
    <div class="panel-header">
      <span class="panel-title">图层</span>
    </div>
    <div class="layer-list">
      <div
        v-for="layer in layers"
        :key="layer.key"
        class="layer-item"
        :class="{ 'is-hidden': !layer.visible }"
        @click.stop="onToggle(layer.key)"
        @mouseenter="hoveredKey = layer.key"
        @mouseleave="hoveredKey = null"
      >
        <span
          class="layer-indicator"
          :style="{ background: layer.color }"
        ></span>
        <span class="layer-name">{{ layer.label }}</span>
        <el-icon class="layer-eye" :size="14">
          <View v-if="layer.visible" />
          <Hide v-else />
        </el-icon>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { View, Hide } from '@element-plus/icons-vue';
import { useScenarioStore } from '@stores/index';
import type { LayerState } from '@/types/index';

const scenarioStore = useScenarioStore();
const hoveredKey = ref<string | null>(null);

interface LayerItem {
  key: keyof LayerState;
  label: string;
  color: string;
}

const LAYER_DEFS: LayerItem[] = [
  { key: 'warehouses', label: '仓库', color: '#4169E1' },
  { key: 'customers', label: '客户点', color: '#32CD32' },
  { key: 'landing_points', label: '起降点', color: '#FFD700' },
  { key: 'rendezvous_points', label: '汇合点', color: '#DDA0DD' },
  { key: 'no_fly_zones', label: '禁飞区', color: '#FF4444' },
  { key: 'height_zones', label: '限高区', color: '#FFEB3B' },
  { key: 'buildings', label: '建筑', color: '#696969' },
  { key: 'roads', label: '道路', color: '#555555' },
  { key: 'corridors', label: '航路/航廊', color: '#00CED1' },
  { key: 'airspace_layers', label: '高度层', color: '#1E90FF' },
  { key: 'vertical_channels', label: '垂直通道', color: '#00BFFF' },
  { key: 'layer_transitions', label: '层间切换', color: '#FF8C00' },
  { key: 'disturbance_zones', label: '扰动区域', color: '#FF6347' },
  { key: 'trajectories', label: '轨迹线', color: '#00BFFF' },
];

const layers = ref<LayerItem[]>(LAYER_DEFS);

function onToggle(key: keyof LayerState) {
  scenarioStore.toggleLayer(key);
}
</script>

<style scoped>
.layer-toggle-panel {
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 6px;
  overflow: hidden;
  user-select: none;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.panel-header {
  padding: 8px 12px;
  background: #f5f5f5;
  border-bottom: 1px solid #e8e8e8;
}

.panel-title {
  font-size: 12px;
  font-weight: 600;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.layer-list {
  padding: 4px 0;
}

.layer-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  cursor: pointer;
  transition: background 0.15s;
}

.layer-item:hover {
  background: rgba(64, 158, 255, 0.06);
}

.layer-item.is-hidden .layer-name {
  color: #bbb;
}

.layer-item.is-hidden .layer-indicator {
  opacity: 0.25;
}

.layer-indicator {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  flex-shrink: 0;
  transition: opacity 0.15s;
}

.layer-name {
  flex: 1;
  font-size: 13px;
  color: #333;
}

.layer-eye {
  color: #999;
  flex-shrink: 0;
}

.layer-item:hover .layer-eye {
  color: #666;
}

.layer-item.is-hidden .layer-eye {
  color: #ddd;
}
</style>
