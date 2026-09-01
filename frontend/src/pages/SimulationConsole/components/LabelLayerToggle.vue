<template>
  <div class="label-layer-panel" @mousedown.stop @click.stop>
    <div class="panel-header" @click="collapsed = !collapsed">
      <span class="panel-title">标签图层</span>
      <el-icon class="collapse-arrow" :size="14">
        <ArrowDown v-if="!collapsed" />
        <ArrowRight v-else />
      </el-icon>
    </div>
    <div v-show="!collapsed" class="layer-list">
      <div
        v-for="layer in layers"
        :key="layer.key"
        class="layer-item"
        :class="{ 'is-hidden': !visibility[layer.key] }"
        @click.stop="emit('toggle', layer.key)"
      >
        <span class="layer-indicator" :style="{ background: layer.color }"></span>
        <span class="layer-name">{{ layer.label }}</span>
        <el-icon class="layer-eye" :size="14">
          <View v-if="visibility[layer.key]" />
          <Hide v-else />
        </el-icon>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * LabelLayerToggle — 仿真控制台「标签图层」开关面板
 *
 * 控制地图上各类型对象的名称标签（title）显隐，避免对象过多时标签堆叠看不清。
 * 仅控制 entity.label.show，不影响对象本身（图标/图形）的显示。
 */
import { ref } from 'vue';
import { View, Hide, ArrowDown, ArrowRight } from '@element-plus/icons-vue';

interface LayerDef {
  key: string;
  label: string;
  color: string;
}

const layers: LayerDef[] = [
  { key: 'uav', label: '无人机', color: '#1E90FF' },
  { key: 'ugv', label: '无人车', color: '#67C23A' },
  { key: 'warehouse', label: '仓库', color: '#4169E1' },
  { key: 'customer', label: '客户点', color: '#32CD32' },
  { key: 'landing', label: '起降点', color: '#FFD700' },
  { key: 'rendezvous', label: '汇合点', color: '#DDA0DD' },
];

defineProps<{
  /** 各标签图层可见性，key 见 layers 定义 */
  visibility: Record<string, boolean>;
}>();

const emit = defineEmits<{
  /** 点击某一图层，key 为 layers 中的 key */
  toggle: [key: string];
}>();

/** 面板是否折叠（点击标题栏切换） */
const collapsed = ref(false);
</script>

<style scoped>
.label-layer-panel {
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 6px;
  overflow: hidden;
  user-select: none;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: #f5f5f5;
  border-bottom: 1px solid #e8e8e8;
  cursor: pointer;
  user-select: none;
}

.collapse-arrow {
  color: #999;
  flex-shrink: 0;
  transition: color 0.15s;
}

.panel-header:hover .collapse-arrow {
  color: #666;
}

.panel-title {
  font-size: 12px;
  font-weight: 600;
  color: #666;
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
  white-space: nowrap;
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
