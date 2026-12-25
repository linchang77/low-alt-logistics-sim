<template>
  <div class="replay-panel">
    <div class="map-wrap">
      <!-- 轨迹加载完成后会飞到第一条轨迹起点，这里的坐标只是加载前的初始视角 -->
      <CesiumMap :lon="DEFAULT_CENTER.lon" :lat="DEFAULT_CENTER.lat" @ready="onReady" />
      <div v-if="loading" class="loading-mask" v-loading="true" />
      <div class="time-badge">
        当前时间 {{ formatSimulationTime(currentTime) }} / {{ formatSimulationTime(maxTime) }}
      </div>
    </div>

    <div class="timeline">
      <el-button size="small" :type="playing ? 'warning' : 'primary'" @click="togglePlay">
        {{ playing ? '暂停' : '播放' }}
      </el-button>
      <el-button size="small" @click="renderAt(currentTime)">刷新</el-button>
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
import { getTrajectories } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatSimulationTime } from '@/utils/format';
import { syncVehicleEntities, removeAllVehicleEntities, type VehicleEntityEntry } from '@/utils/cesium-vehicle';
import { createPolylineEntity, updatePolylineVertices } from '@/utils/cesium-helpers';
import { DEFAULT_CENTER } from '@/utils/coord';
import type { SimulationRun, Trajectory, TrajectoryPoint, Vehicle, VehicleStatus, GeoCoordinate } from '@/types/index';

const props = defineProps<{
  runId: string;
  scenarioId: string;
  run: SimulationRun | null;
  seekTime: number | null;
}>();

const viewer = ref<Cesium.Viewer | null>(null);
let vehicleMap = new Map<string, VehicleEntityEntry>();
const trajectoryPolylineMap = new Map<string, Cesium.Entity>();
const trajectories = ref<Trajectory[]>([]);

const currentTime = ref(0);
const maxTime = ref(0);
const playing = ref(false);
const loading = ref(false);
const vehicleCount = ref(0);

// 回放播放节奏：每跳推进 3 仿真秒、每 0.1 秒一跳 = 30 倍速。
// 3 秒对应仿真控制台的运行步长默认值，也就是轨迹采样间隔 —— 每跳正好落在
// 一个采样点上，不会像 30 秒/跳那样一次跨过 10 个采样点。
// 想改播放快慢就这两个常量一起调，只改一个会连带改变倍速。
const STEP_SECONDS = 3;
const TICK_INTERVAL_MS = 100;
let timer: number | null = null;

function onReady(v: Cesium.Viewer) {
  viewer.value = v;
  loadTrajectories().then(() => {
    renderAt(props.seekTime ?? 0);
  });
}

async function loadTrajectories() {
  if (!viewer.value) return;
  loading.value = true;
  try {
    const res = await getTrajectories(props.runId);
    const data = unwrapResponse<Trajectory[]>(res.data);
    trajectories.value = Array.isArray(data) ? data : [];
    maxTime.value = 0;

    // 为每条轨迹创建折线实体（初始隐藏，回放时按时间增量更新）
    for (const traj of trajectories.value) {
      const id = traj.vehicle_id || traj.vehicle_name;
      const color = traj.vehicle_type === 'uav' ? Cesium.Color.DODGERBLUE : Cesium.Color.LIME;
      const entity = createPolylineEntity(viewer.value!, {
        id: `trajectory-${id}`,
        positions: [],
        color,
        width: 2,
        dashed: traj.vehicle_type === 'uav',
      });
      entity.show = false;
      trajectoryPolylineMap.set(id, entity);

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

/** 在轨迹点序列中插值出指定仿真时刻的载具位置 */
function positionAt(
  points: TrajectoryPoint[],
  time: number,
): { pos: GeoCoordinate; status: string; battery: number } {
  let prev = points[0];
  let next: TrajectoryPoint | null = null;
  for (const p of points) {
    if (p.simulation_time <= time) {
      prev = p;
    } else {
      next = p;
      break;
    }
  }
  if (!next || next.simulation_time <= prev.simulation_time) {
    return {
      pos: { lon: prev.lon, lat: prev.lat, altitude_m: prev.altitude_m ?? undefined },
      status: prev.status,
      battery: prev.battery_percent,
    };
  }
  const ratio = (time - prev.simulation_time) / (next.simulation_time - prev.simulation_time);
  const altitude =
    prev.altitude_m != null && next.altitude_m != null
      ? prev.altitude_m + (next.altitude_m - prev.altitude_m) * ratio
      : (prev.altitude_m ?? next.altitude_m ?? undefined);
  return {
    pos: {
      lon: prev.lon + (next.lon - prev.lon) * ratio,
      lat: prev.lat + (next.lat - prev.lat) * ratio,
      altitude_m: altitude,
    },
    status: prev.status,
    battery: prev.battery_percent,
  };
}

/** 按仿真时间渲染：更新轨迹折线（增量显示）+ 载具位置（插值） */
function renderAt(time: number) {
  if (!viewer.value) return;
  const clamped = Math.max(0, Math.min(time, maxTime.value));
  currentTime.value = clamped;

  const vehicles: Vehicle[] = [];
  for (const traj of trajectories.value) {
    const id = traj.vehicle_id || traj.vehicle_name;
    const points = traj.points;
    if (!points.length) continue;

    // 轨迹折线：只显示到当前时间为止的轨迹段
    const polyline = trajectoryPolylineMap.get(id);
    const visible = points.filter((p) => p.simulation_time <= clamped);
    if (polyline) {
      if (visible.length >= 2) {
        polyline.show = true;
        updatePolylineVertices(
          polyline,
          visible.map((p) => ({
            lon: p.lon,
            lat: p.lat,
            altitude_m: p.altitude_m ?? (traj.vehicle_type === 'uav' ? 50 : 0),
          })),
        );
      } else {
        polyline.show = false;
      }
    }

    const { pos, status, battery } = positionAt(points, clamped);
    vehicles.push({
      id,
      name: traj.vehicle_name || id,
      vehicle_type: traj.vehicle_type,
      status: status as VehicleStatus,
      speed_mps: 0,
      battery_percent: battery,
      capacity: 0,
      position: pos,
    });
  }
  vehicleCount.value = vehicles.length;
  vehicleMap = syncVehicleEntities(viewer.value, vehicles, vehicleMap);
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
      renderAt(Math.min(currentTime.value + STEP_SECONDS, maxTime.value));
    }, TICK_INTERVAL_MS);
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
  renderAt(time);
}

watch(
  () => props.seekTime,
  (t) => {
    if (t != null && viewer.value) {
      stopPlay();
      renderAt(t);
    }
  },
);

onUnmounted(() => {
  stopPlay();
  if (viewer.value && !viewer.value.isDestroyed()) {
    removeAllVehicleEntities(viewer.value);
    for (const entity of trajectoryPolylineMap.values()) {
      viewer.value.entities.remove(entity);
    }
    trajectoryPolylineMap.clear();
    vehicleMap.clear();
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
