<template>
  <div ref="containerRef" class="cesium-container"></div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue';
import * as Cesium from 'cesium';
import {
  altitudeForSpanKm,
  DEFAULT_PITCH_DEG,
  DEFAULT_SPAN_KM,
  lookAtPoint,
} from '@/utils/cesium-helpers';

// ===== Token 配置 =====
const cesiumToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
const hasIonToken = !!cesiumToken;
if (hasIonToken) {
  Cesium.Ion.defaultAccessToken = cesiumToken;
}

/** 地图交互模式 */
export type InteractionMode = 'browse' | 'place' | 'select';

// ===== Props =====
const props = withDefaults(
  defineProps<{
    /**
     * 经度（必填）。
     *
     * 故意不给默认值 —— 一旦有默认值，新写的 `<CesiumMap />` 会悄悄把镜头落在
     * 一个跟数据无关的地方（曾经是北京，而北京禁飞、本项目场景全在上海）。
     * 缺了它 vue-tsc 会在构建时报错，比运行起来才发现便宜。
     */
    lon: number;
    /** 纬度（必填），理由同 lon */
    lat: number;
    /** 初始观察高度（米），不传按默认观察跨度换算 */
    altitude_m?: number;
    /** 是否加载地形 */
    terrain?: boolean;
    /** 交互模式：browse=默认相机控制, place=放置对象, select=拾取Entity */
    interactionMode?: InteractionMode;
  }>(),
  {
    altitude_m: altitudeForSpanKm(DEFAULT_SPAN_KM),
    terrain: false,
    interactionMode: 'browse',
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
  entityClick: [entity: Cesium.Entity];
  cameraChanged: [camera: CameraInfo];
}>();

// ===== State =====
const containerRef = ref<HTMLDivElement | null>(null);
let viewer: Cesium.Viewer | null = null;
let clickHandler: Cesium.ScreenSpaceEventHandler | null = null;
let cameraRemoveListener: Cesium.Event.RemoveCallback | null = null;

onMounted(() => {
  if (!containerRef.value) return;

  // 底图：Carto Voyager 彩色底图（OSM 数据，中国覆盖全，道路完整，标注较 OSM 标准图少，无等高线噪点）
  // CARTO raster 底图现要求 API key（免费申请：https://carto.com/basemaps/apikey，无需账号），
  // 未配置 VITE_CARTO_API_KEY 时瓦片会带 "API key required" 水印
  const cartoApiKey = import.meta.env.VITE_CARTO_API_KEY as string | undefined;
  const baseImageryLayer = new Cesium.ImageryLayer(
    new Cesium.UrlTemplateImageryProvider({
      url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png${
        cartoApiKey ? `?key=${cartoApiKey}` : ''
      }`,
      subdomains: ['a', 'b', 'c', 'd'],
      maximumLevel: 20,
    }),
  );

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
    baseLayer: baseImageryLayer,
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
      pitch: Cesium.Math.toRadians(DEFAULT_PITCH_DEG),
      roll: 0,
    },
  });

  // 点击事件：根据交互模式分发
  clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  clickHandler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      // place 模式：由父组件通过 @click 处理放置逻辑
      if (props.interactionMode === 'place') {
        const cartesian = viewer!.scene.pickPosition(movement.position);
        if (!cartesian || !Cesium.defined(cartesian)) return;
        const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
        emit('click', cartesian, cartographic);
        return;
      }
      // select 模式：拾取 Entity
      if (props.interactionMode === 'select') {
        const picked = viewer!.scene.pick(movement.position);
        if (Cesium.defined(picked) && picked.id) {
          const entity = picked.id as Cesium.Entity;
          emit('entityClick', entity);
        }
        return;
      }
      // browse 模式：先尝试拾取 Entity，没命中则走坐标拾取
      const picked = viewer!.scene.pick(movement.position);
      if (Cesium.defined(picked) && picked.id) {
        const entity = picked.id as Cesium.Entity;
        emit('entityClick', entity);
        return;
      }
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

/**
 * 把相机放到 (lon, lat) 正上方 altitude_m 处（保留当前朝向）。
 *
 * 注意：俯角不为 -90 时，相机所在位置并不是画面中心。要「把某个点摆到画面正中」
 * 请用 lookAt()。
 */
function flyTo(lon: number, lat: number, altitude_m: number) {
  viewer?.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat, altitude_m),
    duration: 1.5,
  });
}

/**
 * 俯瞰某个点：目标点位于画面正中，相机落在 altitude_m 这个高度上。
 *
 * 与 flyTo 的区别就在这里 —— flyTo 是把相机搬到目标点上方，倾斜俯视时画面中心
 * 会偏出目标（俯角 -60°、高度 9600 m 时偏北约 5.5 km），范围小的场景会被推出画面。
 * lookAt 用斜距 + 俯角定位相机，目标点稳定在正中（实现见 utils/cesium-helpers）。
 */
function lookAt(lon: number, lat: number, altitude_m: number, pitchDeg = DEFAULT_PITCH_DEG) {
  if (!viewer) return;
  lookAtPoint(viewer, { lon, lat }, altitude_m, pitchDeg);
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
  lookAt,
  getCartesian: (lon: number, lat: number, alt = 0) =>
    Cesium.Cartesian3.fromDegrees(lon, lat, alt),
});
</script>

<style scoped>
.cesium-container {
  width: 100%;
  height: 100%;
  min-height: 400px;
}
</style>
