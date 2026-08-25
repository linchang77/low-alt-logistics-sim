<template>
  <Teleport to="body">
    <div
      v-if="vehicle"
      class="vehicle-popup"
      :style="{ left: popupX + 'px', top: popupY + 'px' }"
    >
      <div class="popup-header">
        <span class="popup-title">{{ vehicle.name }}</span>
        <el-tag :type="statusTagType" size="small">{{ statusLabel }}</el-tag>
        <el-button size="small" link @click="$emit('close')" class="close-btn">✕</el-button>
      </div>
      <div class="popup-body">
        <div class="info-row">
          <span class="info-label">类型</span>
          <span class="info-value">{{ vehicle.vehicle_type === 'uav' ? '🛸 UAV' : '🚛 UGV' }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">速度</span>
          <span class="info-value">{{ vehicle.speed_mps }} m/s</span>
        </div>
        <div class="info-row">
          <span class="info-label">载重</span>
          <span class="info-value">{{ vehicle.payload_kg ?? 0 }} / {{ vehicle.capacity }} kg</span>
        </div>
        <div class="info-row">
          <span class="info-label">电量</span>
          <span class="info-value">
            <el-progress
              :percentage="vehicle.battery_percent"
              :status="batteryStatus"
              :stroke-width="8"
              :show-text="true"
              style="width: 120px"
            />
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">当前任务</span>
          <span class="info-value">{{ taskInfo }}</span>
        </div>
        <div v-if="vehicle.properties?.current_layer_id" class="info-row">
          <span class="info-label">所在高度层</span>
          <span class="info-value">{{ vehicle.properties.current_layer_id?.slice(0, 12) }}...</span>
        </div>
        <div v-if="vehicle.position" class="info-row">
          <span class="info-label">位置</span>
          <span class="info-value coord"
            >{{ vehicle.position.lon.toFixed(4) }}, {{ vehicle.position.lat.toFixed(4) }}
            <template v-if="vehicle.position.altitude_m"> | {{ vehicle.position.altitude_m.toFixed(0) }}m</template>
          </span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Vehicle, DeliveryTask } from '@/types/index';

const props = defineProps<{
  vehicle: Vehicle | null;
  /** 当前任务列表（用于查找该车辆的任务） */
  tasks: DeliveryTask[];
  /** 弹窗屏幕 X */
  popupX: number;
  /** 弹窗屏幕 Y */
  popupY: number;
}>();

defineEmits<{ close: [] }>();

const statusMap: Record<string, string> = {
  idle: '待命',
  en_route: '行进中',
  delivering: '配送中',
  returning: '返航中',
  charging: '充电中',
  maintenance: '维护中',
  fault: '故障',
};

const statusTagType = computed(() => {
  const s = props.vehicle?.status;
  if (s === 'delivering') return 'warning';
  if (s === 'fault') return 'danger';
  if (s === 'en_route' || s === 'returning') return 'primary';
  if (s === 'idle') return 'info';
  return 'info';
});

const statusLabel = computed(() =>
  props.vehicle ? (statusMap[props.vehicle.status] || props.vehicle.status) : '',
);

const batteryStatus = computed(() => {
  const pct = props.vehicle?.battery_percent ?? 100;
  if (pct < 20) return 'exception';
  if (pct < 40) return 'warning';
  return 'success';
});

const taskInfo = computed(() => {
  if (!props.vehicle) return '—';
  const vtasks = props.tasks.filter(
    (t) => t.vehicle_id === props.vehicle!.id && (t.status === 'in_progress' || t.status === 'pending'),
  );
  if (vtasks.length === 0) return '无活跃任务';
  const t = vtasks[0];
  const kindMap: Record<string, string> = {
    pickup: '取货',
    air_delivery: '空中配送',
    ground_delivery: '地面配送',
    handoff: '货物交接',
    return: '返航',
  };
  return `${kindMap[t.kind] || t.kind} (${t.status})`;
});
</script>

<style scoped>
.vehicle-popup {
  position: fixed;
  z-index: 9999;
  background: rgba(30, 30, 40, 0.95);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 10px;
  padding: 0;
  width: 260px;
  color: #e0e0e0;
  font-size: 13px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  pointer-events: auto;
  transform: translate(-50%, -120%);
}
.popup-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.popup-title {
  font-weight: 600;
  font-size: 14px;
  color: #fff;
  flex: 1;
}
.close-btn {
  color: #999;
  font-size: 14px;
  padding: 2px;
}
.popup-body {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.info-label {
  color: #909399;
  font-size: 12px;
}
.info-value {
  color: #e0e0e0;
  font-size: 12px;
  font-weight: 500;
}
.coord {
  font-family: monospace;
  font-size: 11px;
  color: #a0c4ff;
}
</style>
