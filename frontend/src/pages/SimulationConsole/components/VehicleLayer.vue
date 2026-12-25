<template>
  <div style="display:none"><!-- 纯逻辑组件，无 UI --></div>
</template>

<script setup lang="ts">
/**
 * VehicleLayer — 车辆图层纯逻辑组件
 *
 * 监听 simStore 中的 vehicles / tasks / conflicts，自动同步 Cesium Entity：
 * - 创建/更新/删除车辆 Entity
 * - 追加轨迹点
 * - 渲染任务航点
 * - 高亮冲突
 * - 转发车辆点击事件
 *
 * 通过 defineExpose 暴露轨迹/航点可见性控制。
 */
import { ref, watch, onUnmounted, shallowRef } from 'vue';
import * as Cesium from 'cesium';
import { useSimulationStore } from '@stores/index';
import {
  syncVehicleEntities,
  removeAllVehicleEntities,
  cancelAllAnimations,
  type VehicleEntityEntry,
} from '@/utils/cesium-vehicle';
import {
  appendTrajectoryPoint,
  renderTaskWaypoints,
  clearWaypoints,
  setTrajectoriesVisible,
  setWaypointsVisible,
  disposeAll as disposeTrajectory,
} from '@/utils/cesium-trajectory';
import type { Vehicle } from '@/types/index';

const props = withDefaults(
  defineProps<{
    /** Cesium Viewer 实例 */
    viewer: Cesium.Viewer | null;
    /** 是否在 tick 后自动追加轨迹点 */
    autoTrajectory?: boolean;
    /** 是否显示航点 */
    showWaypoints?: boolean;
    /** 是否显示轨迹 */
    showTrajectories?: boolean;
  }>(),
  {
    autoTrajectory: true,
    showWaypoints: true,
    showTrajectories: true,
  },
);

const emit = defineEmits<{
  'vehicle-click': [vehicle: Vehicle, screenX: number, screenY: number];
}>();

const simStore = useSimulationStore();

// 车辆 Entity 映射：vehicleId → { main, shadow, headingIndicator, lastPos, heading }
const vehicleEntityMap = shallowRef<Map<string, VehicleEntityEntry>>(new Map());

// 上一次的车辆位置（用于轨迹去重）
const lastTrajectoryPos = new Map<string, string>(); // vehicleId → "lon,lat,alt"

// 场景加载后初始渲染
const initialRenderDone = ref(false);

// ===== 监听 Viewer 就绪 + 初始车辆数据 =====
watch(
  () => [props.viewer, simStore.vehicles] as const,
  ([viewer, vehicles]) => {
    if (!viewer || vehicles.length === 0) return;

    if (!initialRenderDone.value) {
      // 首次渲染：批量创建所有车辆 Entity
      const map = syncVehicleEntities(viewer, vehicles, vehicleEntityMap.value);
      vehicleEntityMap.value = map;
      initialRenderDone.value = true;

      // 设置点击事件（通过 Cesium 原生拾取）
      setupEntityClick(viewer);
    }
  },
  { immediate: true },
);

// ===== 监听 vehicles 变化（tick 更新 / 车辆清空） =====
// 下面两个 watcher 都不加 deep：store 里 vehicles/tasks 是 shallowRef，每个 tick 整体换数组，
// 引用变了自然会触发。deep 只会让 Vue 每 tick 白走一遍整棵数据，什么也换不来。
watch(
  () => simStore.vehicles,
  (vehicles) => {
    const viewer = props.viewer;
    if (!viewer || !initialRenderDone.value) return;

    // 同步 Entity：车辆列表被清空（清空场景 / 重置）时也要走这一趟，
    // 否则不在列表里的车辆 Entity 没人删，上一个场景的车会一直留在图上
    const map = syncVehicleEntities(viewer, vehicles, vehicleEntityMap.value);
    vehicleEntityMap.value = map;

    if (vehicles.length === 0) {
      // 同一场景重新仿真时车辆 id 会复用，轨迹去重记录一起清掉
      lastTrajectoryPos.clear();
      return;
    }

    // 追加轨迹点
    if (props.autoTrajectory) {
      for (const v of vehicles) {
        if (!v.position) continue;
        const isUAV = v.vehicle_type === 'uav';
        const posKey = `${v.position.lon.toFixed(6)},${v.position.lat.toFixed(6)},${v.position.altitude_m ?? 0}`;
        // 去重：只有位置真正变化时才追加轨迹点
        if (lastTrajectoryPos.get(v.id) !== posKey) {
          appendTrajectoryPoint(viewer, v.id, v.position, isUAV);
          lastTrajectoryPos.set(v.id, posKey);
        }
      }
    }
  },
);

// ===== 监听任务变化（航点更新） =====
watch(
  () => [simStore.tasks, simStore.vehicles, props.showWaypoints] as const,
  ([tasks, vehicles, showWaypoints]) => {
    const viewer = props.viewer;
    if (!viewer || !showWaypoints) {
      if (viewer) clearWaypoints(viewer);
      return;
    }
    if (tasks.length === 0) {
      clearWaypoints(viewer);
      return;
    }
    renderTaskWaypoints(viewer, tasks, vehicles);
  },
);

// ===== 冲突红圈高亮：已关闭 =====
// 说明：simStore.conflicts 仍由 store 正常更新（StatusPanel 的「冲突次数」照常统计），
//       但不再在地图上绘制红色冲突圈/虚线。
//       如需恢复：重新引入 highlightConflictingVehicles / clearConflictHighlighting，
//       并在此处监听 simStore.conflicts 调用 highlightConflictingVehicles 即可。

// ===== 轨迹/航点图层可见性 =====
watch(
  () => props.showTrajectories,
  (v) => {
    if (props.viewer) setTrajectoriesVisible(props.viewer, v);
  },
);

watch(
  () => props.showWaypoints,
  (v) => {
    if (props.viewer) setWaypointsVisible(props.viewer, v);
  },
);

// ===== 点击拾取 =====
let clickHandler: Cesium.ScreenSpaceEventHandler | null = null;

function setupEntityClick(viewer: Cesium.Viewer): void {
  if (clickHandler) clickHandler.destroy();

  clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  clickHandler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    const picked = viewer.scene.pick(movement.position);
    if (!Cesium.defined(picked) || !picked.id) return;

    const entity = picked.id as Cesium.Entity;
    const eid = entity.id as string;

    // 只处理车辆 Entity 的点击
    if (!eid.startsWith('vehicle-') || eid.endsWith('-shadow')) return;

    const vehicleId = eid.replace('vehicle-', '');
    const vehicle = simStore.vehicles.find((v: Vehicle) => v.id === vehicleId);
    if (!vehicle) return;

    // 获取屏幕坐标
    const rect = viewer.scene.canvas.getBoundingClientRect();
    const screenX = rect.left + movement.position.x;
    const screenY = rect.top + movement.position.y;

    emit('vehicle-click', vehicle, screenX, screenY);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

// ===== 暴露 =====
defineExpose({
  /** 手动触发一次重新渲染 */
  refresh() {
    const viewer = props.viewer;
    if (!viewer) return;
    const map = syncVehicleEntities(viewer, simStore.vehicles, vehicleEntityMap.value);
    vehicleEntityMap.value = map;
  },
  /** 获取车辆 Entity */
  getEntity(vehicleId: string): Cesium.Entity | null {
    const entry = vehicleEntityMap.value.get(vehicleId);
    return entry?.main ?? null;
  },
});

// ===== 清理 =====
onUnmounted(() => {
  clickHandler?.destroy();
  clickHandler = null;
  cancelAllAnimations();
  if (props.viewer && !props.viewer.isDestroyed()) {
    removeAllVehicleEntities(props.viewer);
    disposeTrajectory(props.viewer);
  }
  vehicleEntityMap.value.clear();
  lastTrajectoryPos.clear();
});
</script>
