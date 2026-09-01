<template>
  <div class="replay-panel">
    <div class="map-wrap">
      <CesiumMap @ready="onReady" />
      <div v-if="loading" class="loading-mask" v-loading="true" />
      <div class="time-badge">
        当前时间 {{ formatSimulationTime(currentTime) }} / {{ formatSimulationTime(maxTime) }}
      </div>
    </div>

    <div class="timeline">
      <el-button size="small" :type="playing ? 'warning' : 'primary'" @click="togglePlay">
        {{ playing ? '暂停' : '播放' }}
      </el-button>
      <el-button size="small" @click="seekTo(currentTime)">刷新</el-button>
      <el-slider
        v-model="currentTime"
        :min="0"
        :max="maxTime"
        :step="1"
        :disabled="maxTime === 0"
        style="flex:1"
        @change="onSliderChange"
      />
      <span class="time-text">{{ formatSimulationTime(currentTime) }} / {{ formatSimulationTime(maxTime) }}</span>
    </div>

    <div class="legend">
      <span class="legend-item"><i class="dot uav"></i>UAV 轨迹</span>
      <span class="legend-item"><i class="dot ugv"></i>UGV 轨迹</span>
      <span class="legend-item">载具数：{{ vehicleCount }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue';
import * as Cesium from 'cesium';
import CesiumMap from '@/components/map/CesiumMap.vue';
import { getTrajectories, getReplayState } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatSimulationTime } from '@/utils/format';
import { syncVehicleEntities, removeAllVehicleEntities, type VehicleEntityEntry } from '@/utils/cesium-vehicle';
import { createPolylineEntity } from '@/utils/cesium-helpers';
import type { SimulationRun, Trajectory, ReplayState } from '@/types/index';

const props = defineProps<{
  runId: string;
  scenarioId: string;
  run: SimulationRun | null;
  seekTime: number | null;
}>();

const viewer = ref<Cesium.Viewer | null>(null);
const vehicleMap = new Map<string, VehicleEntityEntry>();
const trajectories = ref<Trajectory[]>([]);

const currentTime = ref(0);
const maxTime = ref(0);
const playing = ref(false);
const loading = ref(false);
const vehicleCount = ref(0);

const STEP_SECONDS = 5;
let timer: number | null = null;

function onReady(v: Cesium.Viewer) {
  viewer.value = v;
  loadTrajectories().then(() => {
    if (props.seekTime != null) {
      seekTo(props.seekTime);
    } else {
      seekTo(0);
    }
  });
}

async function loadTrajectories() {
  if (!viewer.value) return;
  loading.value = true;
  try {
    const res = await getTrajectories(props.runId);
    const data = unwrapResponse<Trajectory[]>(res.data);
    trajectories.value = Array.isArray(data) ? data : [];

    // 绘制轨迹折线
    for (const traj of trajectories.value) {
      const id = traj.vehicle_id || traj.vehicle_name;
      const color = traj.vehicle_type === 'uav' ? Cesium.Color.DODGERBLUE : Cesium.Color.LIME;
      const positions = traj.points.map((p) => ({
        lon: p.lon,
        lat: p.lat,
        altitude_m: p.altitude_m ?? (traj.vehicle_type === 'uav' ? 50 : 0),
      }));
      if (positions.length >= 2) {
        createPolylineEntity(viewer.value!, {
          id: `trajectory-${id}`,
          positions,
          color,
          width: 2,
          dashed: traj.vehicle_type === 'uav',
        });
      }
      // 更新最大时间
      for (const p of traj.points) {
        if (p.simulation_time > maxTime.value) maxTime.value = p.simulation_time;
      }
    }

    if (props.run?.simulation_time && props.run.simulation_time > maxTime.value) {
      maxTime.value = props.run.simulation_time;
    }

    // 飞到第一条轨迹起点
    const first = trajectories.value[0]?.points[0];
    if (first) {
      viewer.value!.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(first.lon, first.lat, 3000),
        duration: 1,
      });
    }
  } catch {
    trajectories.value = [];
  } finally {
    loading.value = false;
  }
}

async function seekTo(time: number) {
  if (!viewer.value) return;
  const clamped = Math.max(0, Math.min(time, maxTime.value || time));
  currentTime.value = clamped;
  loading.value = true;
  try {
    const res = await getReplayState(props.runId, clamped);
    const state = unwrapResponse<ReplayState>(res.data);
    const vehicles = state?.state?.vehicles ?? [];
    vehicleCount.value = vehicles.length;
    syncVehicleEntities(viewer.value!, vehicles, vehicleMap);
  } catch {
    // 回放状态获取失败时保持当前画面
  } finally {
    loading.value = false;
  }
}

function togglePlay() {
  if (playing.value) {
    stopPlay();
  } else {
    if (currentTime.value >= maxTime.value) currentTime.value = 0;
    playing.value = true;
    timer = window.setInterval(() => {
      if (currentTime.value >= maxTime.value) {
        stopPlay();
        return;
      }
      seekTo(Math.min(currentTime.value + STEP_SECONDS, maxTime.value));
    }, 1000);
  }
}

function stopPlay() {
  playing.value = false;
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function onSliderChange(time: number) {
  stopPlay();
  seekTo(time);
}

watch(
  () => props.seekTime,
  (t) => {
    if (t != null && viewer.value) {
      stopPlay();
      seekTo(t);
    }
  },
);

onUnmounted(() => {
  stopPlay();
  if (viewer.value && !viewer.value.isDestroyed()) {
    removeAllVehicleEntities(viewer.value);
  }
});
</script>

<style scoped>
.replay-panel{display:flex;flex-direction:column;gap:10px}
.map-wrap{position:relative;height:560px;border:1px solid #e8e8e8;border-radius:6px;overflow:hidden}
.loading-mask{position:absolute;inset:0;z-index:10;pointer-events:none}
.time-badge{position:absolute;top:10px;left:10px;z-index:5;background:rgba(0,0,0,.65);color:#fff;font-size:12px;padding:4px 10px;border-radius:4px;font-family:monospace}
.timeline{display:flex;align-items:center;gap:10px}
.time-text{font-family:monospace;font-size:13px;color:#606266;min-width:150px;text-align:right}
.legend{display:flex;gap:18px;align-items:center;font-size:12px;color:#606266}
.legend-item{display:inline-flex;align-items:center;gap:5px}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%}
.dot.uav{background:#1e90ff}
.dot.ugv{background:#32cd32}
</style>
