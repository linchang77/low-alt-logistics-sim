<template>
  <div class="coordinate-picker">
    <div class="coord-inputs">
      <div class="coord-field">
        <label>经度</label>
        <el-input-number v-model="localLon" :min="-180" :max="180" :precision="6" :step="0.001" size="small" controls-position="right" />
      </div>
      <div class="coord-field">
        <label>纬度</label>
        <el-input-number v-model="localLat" :min="-90" :max="90" :precision="6" :step="0.001" size="small" controls-position="right" />
      </div>
      <div class="coord-field" v-if="showAltitude">
        <label>高度 (m)</label>
        <el-input-number v-model="localAlt" :min="-500" :max="99999" :precision="1" :step="10" size="small" controls-position="right" />
      </div>
    </div>
    <div class="coord-actions" v-if="showMapPick">
      <el-button size="small" @click="startMapPick" :type="picking ? 'warning' : 'default'">
        <el-icon><MapLocation /></el-icon>
        {{ picking ? '请点击地图...' : '从地图拾取' }}
      </el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { MapLocation } from '@element-plus/icons-vue';
import { DEFAULT_CENTER } from '@/utils/coord';

const props = withDefaults(
  defineProps<{
    modelValue?: { lon?: number; lat?: number; altitude_m?: number };
    showAltitude?: boolean;
    showMapPick?: boolean;
  }>(),
  {
    modelValue: () => ({ lon: DEFAULT_CENTER.lon, lat: DEFAULT_CENTER.lat, altitude_m: 0 }),
    showAltitude: true,
    showMapPick: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: { lon: number; lat: number; altitude_m?: number }];
  'startPick': [];
}>();

const localLon = ref(props.modelValue.lon ?? DEFAULT_CENTER.lon);
const localLat = ref(props.modelValue.lat ?? DEFAULT_CENTER.lat);
const localAlt = ref(props.modelValue.altitude_m ?? 0);
const picking = ref(false);

watch([localLon, localLat, localAlt], ([lon, lat, alt]) => {
  emit('update:modelValue', { lon, lat, altitude_m: alt });
});

watch(
  () => props.modelValue,
  (v) => {
    if (v.lon !== undefined) localLon.value = v.lon;
    if (v.lat !== undefined) localLat.value = v.lat;
    if (v.altitude_m !== undefined) localAlt.value = v.altitude_m;
  },
);

function startMapPick() {
  if (picking.value) {
    picking.value = false;
    return;
  }
  picking.value = true;
  emit('startPick');
}

/** 外部调用：从地图拾取后设置坐标 */
function setFromMapPick(lon: number, lat: number, altitude_m?: number) {
  localLon.value = lon;
  localLat.value = lat;
  if (altitude_m !== undefined) localAlt.value = altitude_m;
  picking.value = false;
}

defineExpose({ setFromMapPick });
</script>

<style scoped>
.coordinate-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.coord-inputs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.coord-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 100px;
}

.coord-field label {
  font-size: 11px;
  color: #9090a0;
}

.coord-actions {
  display: flex;
  gap: 4px;
}
</style>
