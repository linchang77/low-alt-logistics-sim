<template>
  <div ref="containerRef" class="cesium-container"></div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue';
import * as Cesium from 'cesium';

// ===== Token 配置 =====
const cesiumToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
const hasIonToken = !!cesiumToken;
if (hasIonToken) {
  Cesium.Ion.defaultAccessToken = cesiumToken;
}

// ===== Props =====
const props = withDefaults(
  defineProps<{
    /** 经度 */
    lon?: number;
    /** 纬度 */
    lat?: number;
    /** 高度（米） */
    altitude_m?: number;
    /** 是否加载地形 */
    terrain?: boolean;
  }>(),
  {
    lon: 116.3974,
    lat: 39.9093,
    altitude_m: 150000,
    terrain: false,
  },
);

// ===== Emits =====
type CameraInfo = {
  lon: number;
  lat: number;
  altitude_m: number;
  heading: number;
  pitch: number;
  roll: number;
};

const emit = defineEmits<{
  ready: [viewer: Cesium.Viewer];
  click: [cartesian: Cesium.Cartesian3, cartographic: Cesium.Cartographic];
  cameraChanged: [camera: CameraInfo];
}>();

// ===== State =====
const containerRef = ref<HTMLDivElement | null>(null);
let viewer: Cesium.Viewer | null = null;
let clickHandler: Cesium.ScreenSpaceEventHandler | null = null;
let cameraRemoveListener: Cesium.Event.RemoveCallback | null = null;

onMounted(() => {
  if (!containerRef.value) return;

  viewer = new Cesium.Viewer(containerRef.value, {
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    fullscreenButton: false,
    geocoder: false,
    homeButton: false,
    infoBox: true,
    sceneModePicker: false,
    selectionIndicator: false,
    navigationHelpButton: false,
    navigationInstructionsInitiallyVisible: false,
    baseLayer: new Cesium.ImageryLayer(
      new Cesium.OpenStreetMapImageryProvider({
        url: 'https://tile.openstreetmap.org/',
        maximumLevel: 18,
      }),
    ),
  });

  // 默认不加载地形
  viewer.scene.terrainProvider = new Cesium.EllipsoidTerrainProvider();

  // 移除 Cesium Ion 水印
  (viewer.cesiumWidget.creditContainer as HTMLElement).style.display = 'none';

  // 默认视角（中国上空）
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(
      props.lon,
      props.lat,
      props.altitude_m,
    ),
    orientation: {
      heading: Cesium.Math.toRadians(0),
      pitch: Cesium.Math.toRadians(-60),
      roll: 0,
    },
  });

  // 点击拾取坐标
  clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  clickHandler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const cartesian = viewer!.scene.pickPosition(movement.position);
      if (!cartesian || !Cesium.defined(cartesian)) return;
      const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
      emit('click', cartesian, cartographic);
    },
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );

  // 相机变化回调
  cameraRemoveListener = viewer.camera.changed.addEventListener(() => {
    if (!viewer) return;
    const cam = viewer.camera;
    const cartographic = Cesium.Cartographic.fromCartesian(cam.position);
    emit('cameraChanged', {
      lon: Cesium.Math.toDegrees(cartographic.longitude),
      lat: Cesium.Math.toDegrees(cartographic.latitude),
      altitude_m: cartographic.height,
      heading: Cesium.Math.toDegrees(cam.heading),
      pitch: Cesium.Math.toDegrees(cam.pitch),
      roll: Cesium.Math.toDegrees(cam.roll),
    });
  });

  emit('ready', viewer);
});

// ===== 响应地形切换 =====
watch(
  () => props.terrain,
  (enabled) => {
    if (!viewer) return;
    if (enabled && hasIonToken) {
      try {
        viewer.scene.setTerrain(Cesium.Terrain.fromWorldTerrain());
      } catch {
        console.warn('[CesiumMap] 世界地形加载失败');
      }
    } else {
      viewer.scene.terrainProvider = new Cesium.EllipsoidTerrainProvider();
    }
  },
);

// ===== 飞向位置 =====
function flyTo(lon: number, lat: number, altitude_m: number) {
  viewer?.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat, altitude_m),
    duration: 1.5,
  });
}

// ===== 清理 =====
onUnmounted(() => {
  clickHandler?.destroy();
  if (cameraRemoveListener) {
    cameraRemoveListener();
  }
  if (viewer && !viewer.isDestroyed()) {
    viewer.destroy();
  }
  viewer = null;
});

defineExpose({
  getViewer: () => viewer,
  flyTo,
});
</script>

<style scoped>
.cesium-container {
  width: 100%;
  height: 100%;
  min-height: 400px;
}
</style>
