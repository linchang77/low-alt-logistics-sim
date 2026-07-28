import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { GeoCoordinate } from '@/types/index';

export const useMapStore = defineStore('map', () => {
  // --- State ---
  const cameraPosition = ref<GeoCoordinate>({
    lon: 116.3974,
    lat: 39.9093,
    altitude_m: 10000,
  });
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
