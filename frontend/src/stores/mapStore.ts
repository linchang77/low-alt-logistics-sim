import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { GeoCoordinate } from '@/types/index';
import { DEFAULT_CENTER } from '@/utils/coord';

export const useMapStore = defineStore('map', () => {
  // --- State ---
  /**
   * 相机位置。真实值由 CesiumMap 的 cameraChanged 回调写进来，
   * 这里只是「地图还没起来」时的占位中心（上海），所以不带高度。
   *
   * 注意别从 @/utils/cesium-helpers 引常量：那个模块 import 了 Cesium，
   * 会把 240 KB 的 Cesium 代码拖进所有页面共用的 stores chunk（入口直接引它）。
   * 高度取值的换算见 altitudeForSpanKm()。
   */
  const cameraPosition = ref<GeoCoordinate>({ ...DEFAULT_CENTER });
  const cameraHeading = ref<number>(0);
  const cameraPitch = ref<number>(-45);
  const selectedEntityId = ref<string | null>(null);
  const hoveredEntityId = ref<string | null>(null);
  const isMapReady = ref<boolean>(false);

  // --- Actions ---
  function setCameraPosition(pos: GeoCoordinate) {
    cameraPosition.value = pos;
  }

  function setCameraOrientation(heading: number, pitch: number) {
    cameraHeading.value = heading;
    cameraPitch.value = pitch;
  }

  function setSelectedEntity(id: string | null) {
    selectedEntityId.value = id;
  }

  function setMapReady(ready: boolean) {
    isMapReady.value = ready;
  }

  return {
    cameraPosition,
    cameraHeading,
    cameraPitch,
    selectedEntityId,
    hoveredEntityId,
    isMapReady,
    setCameraPosition,
    setCameraOrientation,
    setSelectedEntity,
    setMapReady,
  };
});
