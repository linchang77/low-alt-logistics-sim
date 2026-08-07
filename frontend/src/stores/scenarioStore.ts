import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { ScenarioPackage, LayerState, MapObject } from '@/types/index';

export const useScenarioStore = defineStore('scenario', () => {
  // --- State ---
  const currentScenario = ref<ScenarioPackage | null>(null);
  const scenarioList = ref<ScenarioPackage[]>([]);
  const editingObjectId = ref<string | null>(null);
  const selectedObjectIds = ref<string[]>([]);

  /** 所有图层的对象数据（从 GET /objects 加载） */
  const layerObjects = ref<Record<string, MapObject[]>>({});

  const layerVisibility = ref<LayerState>({
    warehouses: true,
    customers: true,
    landing_points: true,
    no_fly_zones: true,
    height_zones: true,
    buildings: true,
    roads: true,
    rendezvous_points: true,
    corridors: true,
    airspace_layers: true,
    vertical_channels: true,
    layer_transitions: true,
    disturbance_zones: true,
    trajectories: true,
  });

  const hasUnsavedChanges = ref(false);

  // --- Getters ---
  const isEditing = computed(() => editingObjectId.value !== null);

  /** 获取指定图层的对象列表 */
  function getLayerObjects(layerKey: string): MapObject[] {
    return layerObjects.value[layerKey] || [];
  }

  // --- Actions ---
  function setCurrentScenario(scenario: ScenarioPackage | null) {
    currentScenario.value = scenario;
    hasUnsavedChanges.value = false;
  }

  function setLayerObjects(objects: Record<string, MapObject[]>) {
    layerObjects.value = objects;
  }

  function toggleLayer(layer: keyof LayerState) {
    layerVisibility.value[layer] = !layerVisibility.value[layer];
  }

  function setEditingObject(id: string | null) {
    editingObjectId.value = id;
  }

  function clearSelection() {
    selectedObjectIds.value = [];
  }

  function markChanged() {
    hasUnsavedChanges.value = true;
  }

  return {
    // State
    currentScenario,
    scenarioList,
    editingObjectId,
    selectedObjectIds,
    layerObjects,
    layerVisibility,
    hasUnsavedChanges,
    // Getters
    isEditing,
    // Actions
    getLayerObjects,
    setCurrentScenario,
    setLayerObjects,
    toggleLayer,
    setEditingObject,
    clearSelection,
    markChanged,
  };
});
