<template>
  <div class="map-editor-page">
    <!-- 工具栏 -->
    <div class="toolbar">
      <!-- 场景选择 + 保存 -->
      <div class="tool-group scene-bar">
        <el-select
          v-model="loadedScenarioId"
          placeholder="选择场景..."
          size="small"
          style="width:200px"
          clearable
          @change="onScenarioChange"
        >
          <el-option
            v-for="s in scenarioList"
            :key="s.id"
            :label="s.name"
            :value="s.id"
          />
        </el-select>
        <el-button size="small" type="primary" @click="triggerSave" :loading="saving">
          <el-icon><Upload /></el-icon>
          保存
        </el-button>
        <el-tag v-if="saveStatus" size="small" :type="saveStatusType" effect="dark">
          {{ saveStatus }}
        </el-tag>
      </div>
      <el-divider direction="vertical" />
      <div class="tool-group">
        <el-button
          size="small"
          :type="tool === 'warehouse' ? 'primary' : 'default'"
          @click="setTool('warehouse')"
        >
          <el-icon><MapLocation /></el-icon>
          放置仓库
        </el-button>
        <el-button
          size="small"
          :type="tool === 'customer' ? 'primary' : 'default'"
          @click="setTool('customer')"
        >
          <el-icon><User /></el-icon>
          放置客户点
        </el-button>
        <el-button
          size="small"
          :type="tool === 'landing' ? 'primary' : 'default'"
          @click="setTool('landing')"
        >
          <el-icon><Flag /></el-icon>
          放置起降点
        </el-button>
        <el-button
          size="small"
          :type="tool === 'rendezvous' ? 'primary' : 'default'"
          @click="setTool('rendezvous')"
        >
          <el-icon><Connection /></el-icon>
          放置汇合点
        </el-button>
      </div>
      <el-divider direction="vertical" />
      <div class="tool-group">
        <el-button
          size="small"
          :type="tool === 'nofly' ? 'danger' : 'default'"
          @click="setTool('nofly')"
        >
          绘制禁飞区
        </el-button>
        <el-button
          size="small"
          :type="tool === 'height' ? 'warning' : 'default'"
          @click="setTool('height')"
        >
          绘制限高区
        </el-button>
      </div>
      <el-divider direction="vertical" />
      <div class="tool-group">
        <el-button size="small" :disabled="!canUndo" @click="undo">撤销</el-button>
        <el-button size="small" :disabled="!canRedo" @click="redo">重做</el-button>
        <el-button size="small" type="danger" :disabled="!selectedEntityId" @click="deleteSelected">
          <el-icon><Delete /></el-icon>
          删除
        </el-button>
      </div>
      <div class="tool-status">
        <el-tag v-if="tool" size="small" effect="dark">{{ toolLabel }}</el-tag>
        <el-tag type="warning" size="small" effect="dark" v-if="editCount > 0">
          已编辑 {{ editCount }} 处
        </el-tag>
      </div>
    </div>

    <!-- 主体 -->
    <div class="editor-body">
      <div class="map-area">
        <CesiumMap
          ref="mapRef"
          :interaction-mode="currentMode"
          @click="onMapClick"
          @entity-click="onEntityClick"
        />
        <!-- 快捷提示 -->
        <div class="map-overlay-bottom" v-if="placingType && !isDrawing">
          <span>点击地图放置<strong>{{ placingLabel }}</strong>，按 Esc 取消</span>
        </div>
        <!-- 多边形绘制提示 -->
        <div class="map-overlay-bottom drawing" v-if="isDrawing">
          <span>
            已放置 <strong>{{ drawingVertices.length }}</strong> 个顶点
            <template v-if="drawingVertices.length >= 3">— 双击或按 Enter 闭合多边形</template>
            <template v-else>— 至少需要 3 个顶点</template>
          </span>
          <el-button size="small" type="danger" text @click="cancelDrawing" style="margin-left:12px">取消</el-button>
        </div>
      </div>

      <!-- 属性面板拖拽分隔条 -->
      <div class="panel-resizer" @mousedown="startPanelResize"></div>

      <!-- 属性面板 -->
      <div class="property-panel" :style="{ width: panelWidth + 'px' }" v-if="selectedEntityId && selectedEntityInfo">
        <PropertyPanel
          :entity-id="selectedEntityId"
          :entity-name="selectedEntityInfo.name"
          :entity-type="selectedEntityInfo.type"
          :entity-props="selectedEntityInfo.props"
          @save="onPropertySave"
          @delete="onPropertyDelete"
          @cancel="clearSelection"
        />
      </div>
      <div class="property-panel placeholder" :style="{ width: panelWidth + 'px' }" v-else>
        <el-icon :size="32" color="#444"><InfoFilled /></el-icon>
        <p>点击地图上的对象查看属性</p>
        <p class="hint">或使用工具栏放置新对象</p>
      </div>
    </div>

    <!-- 快速创建对话框（点对象） -->
    <el-dialog
      v-model="quickCreateVisible"
      :title="'新建' + placingLabel"
      width="380px"
      @close="onQuickCreateClosed"
    >
      <el-form :model="quickCreateForm" label-width="80px" label-position="left">
        <el-form-item label="名称">
          <el-input v-model="quickCreateForm.name" placeholder="输入对象名称" />
        </el-form-item>
        <el-form-item v-if="placingType === 'warehouse'" label="容量">
          <el-input-number v-model="quickCreateForm.capacity" :min="1" :max="99999" />
        </el-form-item>
        <el-form-item v-if="placingType === 'customer'" label="默认需求">
          <el-input-number v-model="quickCreateForm.default_demand" :min="0" :max="9999" :step="1" />
        </el-form-item>
        <el-form-item v-if="placingType === 'landing'" label="容量">
          <el-input-number v-model="quickCreateForm.capacity" :min="1" :max="100" />
        </el-form-item>
        <el-form-item label="高度 (m)">
          <el-input-number v-model="quickCreateForm.altitude_m" :min="0" :max="9999" :step="1" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quickCreateVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmCreate">创建</el-button>
      </template>
    </el-dialog>

    <!-- 多边形确认对话框 -->
    <el-dialog
      v-model="polygonDialogVisible"
      :title="'新建' + placingLabel"
      width="400px"
      @close="onPolygonDialogClosed"
    >
      <el-form :model="polygonForm" label-width="100px" label-position="left">
        <el-form-item label="名称">
          <el-input v-model="polygonForm.name" placeholder="输入名称" />
        </el-form-item>
        <div v-if="placingType === 'height'">
          <el-form-item label="最低高度 (m)">
            <el-input-number v-model="polygonForm.min_height_m" :min="0" :max="9999" :step="10" />
          </el-form-item>
          <el-form-item label="最高高度 (m)">
            <el-input-number v-model="polygonForm.max_height_m" :min="0" :max="9999" :step="10" />
          </el-form-item>
        </div>
        <el-form-item v-if="placingType === 'nofly'" label="高度上限 (m)">
          <el-input-number v-model="polygonForm.max_height_m" :min="0" :max="9999" :step="10" />
        </el-form-item>
        <el-form-item label="生效开始时间">
          <el-time-picker
            v-model="polygonForm.active_start"
            placeholder="可选，留空表示始终生效"
            style="width:100%"
            format="HH:mm"
            value-format="HH:mm"
          />
        </el-form-item>
        <el-form-item label="生效结束时间">
          <el-time-picker
            v-model="polygonForm.active_end"
            placeholder="可选，留空表示始终生效"
            style="width:100%"
            format="HH:mm"
            value-format="HH:mm"
          />
        </el-form-item>
      </el-form>
      <div class="vertex-count">
        共 <strong>{{ drawingVertices.length }}</strong> 个顶点
      </div>
      <template #footer>
        <el-button @click="onPolygonDialogClosed">取消</el-button>
        <el-button type="primary" @click="confirmPolygon">创建多边形</el-button>
      </template>
    </el-dialog>

    <!-- 保存命名对话框 -->
    <el-dialog v-model="saveNameDialogVisible" title="保存场景" width="400px">
      <el-form :model="saveNameForm" label-width="80px">
        <el-form-item label="场景名称">
          <el-input v-model="saveNameForm.name" placeholder="输入场景名称" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="saveNameDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="confirmSaveNewScenario">创建并保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onUnmounted, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { MapLocation, User, Flag, Connection, Delete, InfoFilled, Upload } from '@element-plus/icons-vue';
import * as Cesium from 'cesium';
import CesiumMap from '@/components/map/CesiumMap.vue';
import PropertyPanel from '@/components/common/PropertyPanel.vue';
import { useScenarioStore } from '@stores/index';
import type { InteractionMode } from '@/components/map/CesiumMap.vue';
import type { GeoCoordinate, MapObjectType, MapObject } from '@/types/index';
import type { ScenarioPackage, ObjectsLayerData } from '@/types/index';
import {
  createPointEntity,
  createPolygonEntity,
  createPolylineEntity,
  updateEntityLabel,
  removeEntity,
  highlightEntity,
  setEntityVisibility,
  removeAllEntities,
  LAYER_COLORS,
  parseEntityPrefix,
} from '@/utils/cesium-helpers';
import { getScenarios, getObjects, createObject, deleteObject, createScenario } from '@api/index';

// ===== 场景加载 / 保存 =====
const scenarioList = ref<ScenarioPackage[]>([]);
const loadedScenarioId = ref<string | null>(null);
const saving = ref(false);
const saveStatus = ref('');
const saveStatusType = ref<'success' | 'error' | 'warning' | 'info'>('success');

/** token → 后端 object_type */
const PREFIX_TO_OBJECT_TYPE: Record<string, MapObjectType> = {
  warehouse: 'warehouses',
  cust: 'customers',
  landing: 'landing_points',
  rendezvous: 'rendezvous_points',
  nofly: 'no_fly_zones',
  heightlimit: 'height_zones',
};

onMounted(() => loadScenarioList());

async function loadScenarioList() {
  try {
    const res = await getScenarios({ page: 1, page_size: 50 });

    // 兼容后端直接返回 / 包裹返回两种格式
    const body = res.data as unknown as Record<string, unknown>;
    let data: { items?: ScenarioPackage[] } | ScenarioPackage[];

    if (body && 'data' in body && 'code' in body) {
      // 包裹格式 { code, message, data }
      data = body.data as { items?: ScenarioPackage[] };
    } else if (body && 'items' in body) {
      // 分页格式 { items, total, page, ... }
      data = body as { items?: ScenarioPackage[] };
    } else if (Array.isArray(body)) {
      // 直接返回数组
      data = body as ScenarioPackage[];
      scenarioList.value = data;
      return;
    } else {
      scenarioList.value = [];
      return;
    }

    scenarioList.value = (data as { items?: ScenarioPackage[] }).items || [];

    // 如果 API 列表为空，尝试从 store 中取当前场景作为备选
    if (scenarioList.value.length === 0 && scenarioStore.currentScenario) {
      scenarioList.value = [scenarioStore.currentScenario];
    }
  } catch (e) {
    console.warn('[MapEditor] 加载场景列表失败:', e);
    // fallback：从 store 读取
    if (scenarioStore.currentScenario) {
      scenarioList.value = [scenarioStore.currentScenario];
    } else {
      scenarioList.value = [];
    }
  }
}

async function onScenarioChange(scenarioId: string | null) {
  if (!scenarioId) return;
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  removeAllEntities(viewer);
  editCount.value = 0;
  clearSelection();

  try {
    const res = await getObjects(scenarioId);
    const body = res.data as unknown as Record<string, unknown>;
    let layers: ObjectsLayerData;

    if (body && 'data' in body && 'code' in body) {
      layers = (body.data as ObjectsLayerData) || {} as ObjectsLayerData;
    } else {
      layers = body as unknown as ObjectsLayerData;
    }

    renderBackendObjects(viewer, layers);
    saveStatus.value = '已加载';
    saveStatusType.value = 'success';
  } catch (e) {
    console.warn('[MapEditor] 加载对象失败:', e);
    ElMessage.error('加载场景对象失败');
  }
}

/** 将后端返回的对象渲染到地图 */
function renderBackendObjects(viewer: Cesium.Viewer, layers: ObjectsLayerData) {
  const prefixMap: Record<string, { prefix: string; color: Cesium.Color }> = {
    warehouses: { prefix: 'warehouse', color: LAYER_COLORS.warehouse },
    customers: { prefix: 'cust', color: LAYER_COLORS.customer },
    landing_points: { prefix: 'landing', color: LAYER_COLORS.landing_point },
    rendezvous_points: { prefix: 'rendezvous', color: LAYER_COLORS.rendezvous },
    no_fly_zones: { prefix: 'nofly', color: LAYER_COLORS.no_fly_zone },
    height_zones: { prefix: 'heightlimit', color: LAYER_COLORS.height_zone },
  };

  for (const [layerKey, objs] of Object.entries(layers)) {
    if (!Array.isArray(objs)) continue;
    const cfg = prefixMap[layerKey];
    if (!cfg) continue;

    for (const obj of objs as MapObject[]) {
      if (obj.position) {
        createPointEntity(viewer, {
          id: `${cfg.prefix}-${obj.id}`,
          position: obj.position,
          color: cfg.color,
          label: obj.name || undefined,
          pixelSize: 10,
        });
      } else if (obj.polygon && obj.polygon.length >= 3) {
        const fillColor = layerKey === 'no_fly_zones'
          ? LAYER_COLORS.no_fly_zone
          : LAYER_COLORS.height_zone;
        const outlineColor = layerKey === 'no_fly_zones'
          ? LAYER_COLORS.no_fly_zone_outline
          : LAYER_COLORS.height_zone_outline;
        createPolygonEntity(viewer, {
          id: `${cfg.prefix}-${obj.id}`,
          positions: obj.polygon,
          fillColor,
          outlineColor,
          name: obj.name || undefined,
        });
      }
    }
  }

  // 渲染建筑（多边形）参考层（只读，不参与编辑/保存）
  for (const building of layers.buildings ?? []) {
    if (building.polygon && building.polygon.length >= 3) {
      createPolygonEntity(viewer, {
        id: `building-${building.id}`,
        positions: building.polygon,
        fillColor: LAYER_COLORS.building,
        outlineColor: LAYER_COLORS.building_outline,
        clampToGround: true,
        name: building.name || undefined,
      });
    }
  }
}

// ===== 保存命名对话框 =====
const saveNameDialogVisible = ref(false);
const saveNameForm = reactive({ name: '' });

/** 触发保存：没选场景时先弹出命名框 */
function triggerSave() {
  if (loadedScenarioId.value) {
    doSaveObjects();
    return;
  }
  saveNameForm.name = `手动编辑 - ${new Date().toLocaleString('zh-CN')}`;
  saveNameDialogVisible.value = true;
}

/** 命名对话框中点确认：创建场景 + 保存对象 */
async function confirmSaveNewScenario() {
  if (!saveNameForm.name.trim()) {
    ElMessage.warning('名称不能为空');
    return;
  }
  saving.value = true;
  saveNameDialogVisible.value = false;

  try {
    const res = await createScenario({
      name: saveNameForm.name.trim(),
      template_id: 'city',
      parameters: {},
    });
    const body = res.data as unknown as Record<string, unknown>;
    let scenario: ScenarioPackage;
    if (body && 'data' in body && 'code' in body) {
      scenario = body.data as ScenarioPackage;
    } else {
      scenario = body as unknown as ScenarioPackage;
    }
    loadedScenarioId.value = scenario.id;
    scenarioStore.setCurrentScenario(scenario);
    ElMessage.success(`已创建场景: ${scenario.name}`);
  } catch {
    ElMessage.error('创建场景失败');
    saving.value = false;
    return;
  }

  await doSaveObjects();
}

/** 实际保存所有编辑到后端 */
async function doSaveObjects() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer || !loadedScenarioId.value) return;

  let created = 0;
  let failed = 0;

  for (let i = 0; i < viewer.entities.values.length; i++) {
    const entity = viewer.entities.values[i];
    const entityId = entity.id as string;

    if (entityId.startsWith('__')) continue;
    if (!entityId.includes('-local-')) continue;

    const prefix = parseEntityPrefix(entityId);
    const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
    if (!objectType) continue;

    const objBody: Record<string, unknown> = { name: entity.name || entity.id };

    if (entity.position) {
      const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
      if (pos) {
        const c = Cesium.Cartographic.fromCartesian(pos);
        objBody.position = {
          lon: Cesium.Math.toDegrees(c.longitude),
          lat: Cesium.Math.toDegrees(c.latitude),
          altitude_m: c.height,
        };
      }
    }

    if (entity.polygon?.hierarchy) {
      const hierarchy = (entity.polygon.hierarchy as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now()) as Cesium.PolygonHierarchy;
      if (hierarchy?.positions) {
        objBody.polygon = hierarchy.positions.map((p: Cesium.Cartesian3) => {
          const c = Cesium.Cartographic.fromCartesian(p);
          return { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: c.height };
        });
      }
    }

    try {
      await createObject(loadedScenarioId.value, objectType, objBody);
      created++;
    } catch {
      failed++;
    }
  }

  saving.value = false;
  if (failed > 0) {
    saveStatus.value = `已保存 ${created} 个，${failed} 个失败`;
    saveStatusType.value = 'warning';
  } else {
    saveStatus.value = `已保存 ${created} 个对象`;
    saveStatusType.value = 'success';
    onScenarioChange(loadedScenarioId.value);
  }
}

// ===== 创建时自动保存 =====
async function autoSaveCreate(entityId: string, prefix: string) {
  if (!loadedScenarioId.value) return; // 没有加载场景，不自动保存
  const objectType = PREFIX_TO_OBJECT_TYPE[prefix];
  if (!objectType) return;

  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const entity = viewer.entities.getById(entityId);
  if (!entity) return;

  const body: Record<string, unknown> = { name: entity.name || entity.id };
  if (entity.position) {
    const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
    if (pos) {
      const c = Cesium.Cartographic.fromCartesian(pos);
      body.position = { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: c.height };
    }
  }
  if (entity.polygon?.hierarchy) {
    const hierarchy = (entity.polygon.hierarchy as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now()) as Cesium.PolygonHierarchy;
    if (hierarchy?.positions) {
      body.polygon = hierarchy.positions.map((p: Cesium.Cartesian3) => {
        const c = Cesium.Cartographic.fromCartesian(p);
        return { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: c.height };
      });
    }
  }

  try {
    await createObject(loadedScenarioId.value, objectType, body);
    saveStatus.value = '已保存';
    saveStatusType.value = 'success';
  } catch {
    saveStatus.value = '保存失败';
    saveStatusType.value = 'error';
  }
}

// ===== Stores =====
const scenarioStore = useScenarioStore();

// ===== 工具类型 =====
type EditorTool =
  | 'warehouse' | 'customer' | 'landing' | 'rendezvous'
  | 'nofly' | 'height' | null;

/** tool → 颜色 */
const TOOL_TO_COLOR: Record<string, Cesium.Color> = {
  warehouse: LAYER_COLORS.warehouse,
  customer: LAYER_COLORS.customer,
  landing: LAYER_COLORS.landing_point,
  rendezvous: LAYER_COLORS.rendezvous,
};

/** tool → entity ID 前缀 */
const TOOL_TO_PREFIX: Record<string, string> = {
  warehouse: 'warehouse',
  customer: 'cust',
  landing: 'landing',
  rendezvous: 'rendezvous',
  nofly: 'nofly',
  height: 'heightlimit',
};

/** 层 key → entity 前缀 */
const LAYER_TO_PREFIX: Record<string, string> = {
  warehouses: 'warehouse-',
  customers: 'cust-',
  landing_points: 'landing-',
  rendezvous_points: 'rendezvous-',
  no_fly_zones: 'nofly-',
  height_zones: 'heightlimit-',
};

// ===== 状态 =====
const tool = ref<EditorTool>(null);
const selectedEntityId = ref<string | null>(null);
const editCount = ref(0);
const mapRef = ref<InstanceType<typeof CesiumMap> | null>(null);
// 右侧属性面板宽度（可拖拽调整）
const panelWidth = ref(280);

/** 拖动分隔条调整属性面板宽度 */
function startPanelResize(e: MouseEvent) {
  e.preventDefault();
  const startX = e.clientX;
  const startWidth = panelWidth.value;
  const onMove = (ev: MouseEvent) => {
    // 向左拖动分隔条 => 面板变宽
    panelWidth.value = Math.min(640, Math.max(220, startWidth + (startX - ev.clientX)));
  };
  const onUp = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
}

// 快速创建对话框
const quickCreateVisible = ref(false);
const placingType = ref<string | null>(null);
const placingCoord = ref<GeoCoordinate | null>(null);
const quickCreateForm = ref({
  name: '',
  capacity: 100,
  default_demand: 5,
  altitude_m: 0,
});

// 选中实体信息
interface SelectedInfo {
  name: string;
  type: string;
  props: Record<string, unknown>;
}
const selectedEntityInfo = ref<SelectedInfo | null>(null);

// ===== 多边形绘制状态 =====
const isDrawing = ref(false);
const drawingVertices = ref<GeoCoordinate[]>([]);
let drawingPreviewLine: Cesium.Entity | null = null;
let drawingPreviewPolygon: Cesium.Entity | null = null;
let drawingCanvasHandler: Cesium.ScreenSpaceEventHandler | null = null;
let drawingClickTimer: ReturnType<typeof setTimeout> | null = null;

const polygonDialogVisible = ref(false);
const polygonForm = ref({
  name: '',
  min_height_m: 50,
  max_height_m: 300,
  active_start: '',
  active_end: '',
});

// ===== 计算属性 =====
const currentMode = computed<InteractionMode>(() => {
  if (isDrawing.value) return 'browse';
  if (tool.value === 'nofly' || tool.value === 'height') return 'browse';
  if (tool.value) return 'place';
  return 'browse';
});

const placingLabel = computed(() => {
  const map: Record<string, string> = {
    warehouse: '仓库',
    customer: '客户点',
    landing: '起降点',
    rendezvous: '汇合点',
    nofly: '禁飞区',
    height: '限高区',
  };
  return placingType.value ? map[placingType.value] || '' : '';
});

const toolLabel = computed(() => {
  const map: Record<string, string> = {
    warehouse: '放置仓库',
    customer: '放置客户点',
    landing: '放置起降点',
    rendezvous: '放置汇合点',
    nofly: '绘制禁飞区',
    height: '绘制限高区',
  };
  return tool.value ? map[tool.value] : '';
});

// ===== 工具切换 =====
function setTool(t: EditorTool) {
  if (tool.value === t) {
    endDrawing();
    tool.value = null;
    placingType.value = null;
    return;
  }
  // 切换工具前先结束之前的绘制
  endDrawing();
  tool.value = t;
  placingType.value = t;
  clearSelection();

  // 进入多边形绘制模式
  if (t === 'nofly' || t === 'height') {
    startDrawing();
  }
}

// ===== 地图点击（CesiumMap 的 click 事件） =====
function onMapClick(_cartesian: Cesium.Cartesian3, _cartographic: Cesium.Cartographic) {
  if (!tool.value) return;

  // 多边形绘制由 canvas handler 处理
  if (isDrawing.value) return;

  // 点对象放置
  const coord: GeoCoordinate = {
    lon: Cesium.Math.toDegrees(_cartographic.longitude),
    lat: Cesium.Math.toDegrees(_cartographic.latitude),
    altitude_m: _cartographic.height,
  };

  placingType.value = tool.value;
  placingCoord.value = coord;
  quickCreateForm.value = {
    name: getDefaultName(tool.value),
    capacity: 100,
    default_demand: 5,
    altitude_m: Math.round(_cartographic.height),
  };
  quickCreateVisible.value = true;
}

// ===== 多边形绘制 =====

/** 开始绘制 */
function startDrawing() {
  isDrawing.value = true;
  drawingVertices.value = [];

  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  drawingCanvasHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  // 单击：添加顶点（带双击延迟）
  drawingCanvasHandler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      // 用延迟区分单击和双击
      if (drawingClickTimer) {
        clearTimeout(drawingClickTimer);
        drawingClickTimer = null;
        // 这是双击 → 闭合
        closePolygon();
        return;
      }

      drawingClickTimer = setTimeout(() => {
        drawingClickTimer = null;
        // 这是单击 → 添加顶点
        addDrawingVertex(movement.position);
      }, 280);
    },
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );

  // 鼠标移动：更新预览线（跟随鼠标到最后一个顶点）
  drawingCanvasHandler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
      updateDrawingPreviewCursor(movement.endPosition);
    },
    Cesium.ScreenSpaceEventType.MOUSE_MOVE,
  );

  ElMessage.info('点击地图添加顶点，双击或按 Enter 闭合多边形');
}

/** 添加绘制顶点 */
function addDrawingVertex(screenPos: Cesium.Cartesian2) {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const cartesian = viewer.scene.pickPosition(screenPos);
  if (!cartesian || !Cesium.defined(cartesian)) return;

  const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
  drawingVertices.value.push({
    lon: Cesium.Math.toDegrees(cartographic.longitude),
    lat: Cesium.Math.toDegrees(cartographic.latitude),
    altitude_m: 0,
  });

  updateDrawingPreview();
}

/** 更新预览（固定顶点连线 + 半透明填充） */
function updateDrawingPreview() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  // 移除旧预览
  if (drawingPreviewLine) {
    viewer.entities.remove(drawingPreviewLine);
    drawingPreviewLine = null;
  }
  if (drawingPreviewPolygon) {
    viewer.entities.remove(drawingPreviewPolygon);
    drawingPreviewPolygon = null;
  }

  const verts = drawingVertices.value;
  if (verts.length < 2) return;

  const fillColor = tool.value === 'nofly'
    ? LAYER_COLORS.no_fly_zone
    : LAYER_COLORS.height_zone;
  const outlineColor = tool.value === 'nofly'
    ? LAYER_COLORS.no_fly_zone_outline
    : LAYER_COLORS.height_zone_outline;

  // 预览线（含最后一段回到第一个顶点的虚线）
  const lineVerts = [...verts, verts[0]];
  drawingPreviewLine = createPolylineEntity(viewer, {
    id: '__drawing_preview_line__',
    positions: lineVerts,
    color: outlineColor,
    width: 2,
    dashed: true,
  });

  // 如果有 3+ 个顶点，显示半透明填充预览
  if (verts.length >= 3) {
    drawingPreviewPolygon = createPolygonEntity(viewer, {
      id: '__drawing_preview_polygon__',
      positions: verts,
      fillColor: fillColor,
      outlineColor: outlineColor,
    });
  }
}

/** 更新绘制时鼠标跟随效果（从最后一个顶点到鼠标位置的虚线） */
function updateDrawingPreviewCursor(screenPos: Cesium.Cartesian2) {
  // 简化：移动时不需要实时跟随线，顶点连线预览已足够
  void screenPos;
}

/** 闭合多边形：弹出属性对话框 */
function closePolygon() {
  if (drawingVertices.value.length < 3) {
    ElMessage.warning('至少需要 3 个顶点才能闭合多边形');
    return;
  }

  // 清理预览
  clearDrawingPreview();

  placingType.value = tool.value;
  polygonForm.value = {
    name: tool.value === 'nofly' ? '新禁飞区' : '新限高区',
    min_height_m: 0,
    max_height_m: tool.value === 'nofly' ? 120 : 300,
    active_start: '',
    active_end: '',
  };
  polygonDialogVisible.value = true;

  // 停止交互但保留顶点数据，等用户确认后创建
  stopDrawingInteraction();
  isDrawing.value = false;
}

/** 确认创建多边形 */
function confirmPolygon() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer || !placingType.value) return;

  const type = placingType.value;
  const prefix = TOOL_TO_PREFIX[type];
  const entityId = `${prefix}-local-${Date.now()}`;

  const fillColor = type === 'nofly'
    ? LAYER_COLORS.no_fly_zone
    : LAYER_COLORS.height_zone;
  const outlineColor = type === 'nofly'
    ? LAYER_COLORS.no_fly_zone_outline
    : LAYER_COLORS.height_zone_outline;

  const entity = createPolygonEntity(viewer, {
    id: entityId,
    positions: drawingVertices.value,
    fillColor,
    outlineColor,
    name: polygonForm.value.name,
  });

  // 保存元信息
  entity.properties = new Cesium.PropertyBag();
  entity.properties.addProperty('editorType', type);
  entity.properties.addProperty('objectName', polygonForm.value.name);
  entity.properties.addProperty('min_height_m', polygonForm.value.min_height_m);
  entity.properties.addProperty('max_height_m', polygonForm.value.max_height_m);
  if (polygonForm.value.active_start) {
    entity.properties.addProperty('active_start', polygonForm.value.active_start);
  }
  if (polygonForm.value.active_end) {
    entity.properties.addProperty('active_end', polygonForm.value.active_end);
  }

  // 记录撤销
  pushUndo({ action: 'add', entityId: entityId, entityKind: 'polygon', snapshot: snapshotEntity(entity, 'polygon') });

  editCount.value++;
  polygonDialogVisible.value = false;
  drawingVertices.value = [];
  placingType.value = null;
  ElMessage.success(`${polygonForm.value.name} 已创建`);

  selectEntity(entity);
  autoSaveCreate(entityId, prefix);
}

/** 取消绘制 */
function cancelDrawing() {
  endDrawing();
  tool.value = null;
}

/** 完全结束绘制并清理 */
function endDrawing() {
  stopDrawingInteraction();
  clearDrawingPreview();
  isDrawing.value = false;
  drawingVertices.value = [];
}

function stopDrawingInteraction() {
  if (drawingClickTimer) {
    clearTimeout(drawingClickTimer);
    drawingClickTimer = null;
  }
  if (drawingCanvasHandler) {
    drawingCanvasHandler.destroy();
    drawingCanvasHandler = null;
  }
}

function clearDrawingPreview() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;
  if (drawingPreviewLine) {
    viewer.entities.remove(drawingPreviewLine);
    drawingPreviewLine = null;
  }
  if (drawingPreviewPolygon) {
    viewer.entities.remove(drawingPreviewPolygon);
    drawingPreviewPolygon = null;
  }
}

// ===== 确认创建 =====
function confirmCreate() {
  if (!placingType.value || !placingCoord.value) return;

  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const type = placingType.value;
  const prefix = TOOL_TO_PREFIX[type];
  const color = TOOL_TO_COLOR[type];
  // 用时间戳生成临时 ID（后端保存后可替换为正式 ID）
  const entityId = `${prefix}-local-${Date.now()}`;
  const coord = {
    ...placingCoord.value!,
    altitude_m: quickCreateForm.value.altitude_m || placingCoord.value!.altitude_m,
  };

  const entity = createPointEntity(viewer, {
    id: entityId,
    position: coord,
    color: color || LAYER_COLORS.warehouse,
    label: quickCreateForm.value.name,
  });

  // 保存 entity 元信息到 properties
  entity.properties = new Cesium.PropertyBag();
  entity.properties.addProperty('editorType', type);
  entity.properties.addProperty('objectName', quickCreateForm.value.name);
  entity.properties.addProperty('altitude_m', quickCreateForm.value.altitude_m);
  if (type === 'warehouse') {
    entity.properties.addProperty('capacity', quickCreateForm.value.capacity);
  }
  if (type === 'customer') {
    entity.properties.addProperty('default_demand', quickCreateForm.value.default_demand);
  }

  // 记录编辑
  pushUndo({ action: 'add', entityId: entityId, entityKind: 'point', snapshot: snapshotEntity(entity, 'point') });
  editCount.value++;
  quickCreateVisible.value = false;
  placingType.value = null;

  ElMessage.success(`${quickCreateForm.value.name} 已创建`);

  // 选中 + 自动保存
  selectEntity(entity);
  autoSaveCreate(entityId, prefix);
}

// ===== Entity 选择 =====
function onEntityClick(entity: Cesium.Entity) {
  // 忽略绘制中 / 预览实体的点击
  if (isDrawing.value) return;
  if (entity.id.startsWith('__drawing_')) return;

  // 忽略放置模式下的点击
  if (tool.value && !isDrawing.value) return;

  selectEntity(entity);
}

function selectEntity(entity: Cesium.Entity) {
  // 取消之前高亮
  if (selectedEntityId.value) {
    const prevEntity = mapRef.value?.getViewer()?.entities.getById(selectedEntityId.value);
    if (prevEntity) highlightEntity(prevEntity, false);
  }

  // 高亮新 Entity
  highlightEntity(entity, true);
  selectedEntityId.value = entity.id;

  // 解析类型
  const prefix = parseEntityPrefix(entity.id);
  const typeMap: Record<string, string> = {
    warehouse: '仓库',
    cust: '客户点',
    landing: '起降点',
    rendezvous: '汇合点',
    nofly: '禁飞区',
    heightlimit: '限高区',
  };

  // 收集属性
  const props: Record<string, unknown> = {};
  if ((entity as Cesium.Entity).properties) {
    const bag = ((entity as Cesium.Entity).properties as Cesium.PropertyBag);
    for (const name of bag.propertyNames) {
      try {
        props[name] = (bag[name] as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now());
      } catch { /* ignore */ }
    }
  }

  // 读取位置
  const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
  if (pos) {
    const carto = Cesium.Cartographic.fromCartesian(pos);
    props.lon = Cesium.Math.toDegrees(carto.longitude);
    props.lat = Cesium.Math.toDegrees(carto.latitude);
    props.altitude_m = carto.height;
  }

  selectedEntityInfo.value = {
    name: (entity.name || entity.id) as string,
    type: prefix ? typeMap[prefix] || '未知' : '未知',
    props,
  };
}

function clearSelection() {
  if (selectedEntityId.value) {
    const prevEntity = mapRef.value?.getViewer()?.entities.getById(selectedEntityId.value);
    if (prevEntity) highlightEntity(prevEntity, false);
  }
  selectedEntityId.value = null;
  selectedEntityInfo.value = null;
}

// ===== 删除 =====
function deleteSelected() {
  if (!selectedEntityId.value) return;
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  ElMessageBox.confirm('确定要删除该对象吗？', '确认删除', {
    confirmButtonText: '删除',
    cancelButtonText: '取消',
    type: 'warning',
  }).then(() => {
    const entity = viewer.entities.getById(selectedEntityId.value!);
    const kind = entity?.polygon ? 'polygon' as const : 'point' as const;
    const snap = snapshotEntity(entity!, kind);
    pushUndo({ action: 'delete', entityId: selectedEntityId.value!, entityKind: kind, snapshot: snap });

    // 从后端也删除（仅限已保存的非临时对象）
    const deletedId = selectedEntityId.value!;
    if (loadedScenarioId.value && !deletedId.includes('-local-')) {
      const prefix = parseEntityPrefix(deletedId);
      const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
      if (objectType) {
        const backendId = deletedId.slice((prefix?.length || 0) + 1);
        deleteObject(loadedScenarioId.value, objectType, backendId).catch(() => {});
      }
    }

    removeEntity(viewer, deletedId);
    editCount.value++;
    selectedEntityId.value = null;
    selectedEntityInfo.value = null;
    ElMessage.success('已删除');
  }).catch(() => {});
}

// ===== 属性面板事件 =====
function onPropertySave(data: { name: string; props: Record<string, unknown> }) {
  if (!selectedEntityId.value) return;
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const entity = viewer.entities.getById(selectedEntityId.value);
  if (!entity) return;

  // 更新标签
  updateEntityLabel(entity, data.name);

  // 更新 entity 属性
  if ((entity as Cesium.Entity).properties) {
    const bag = ((entity as Cesium.Entity).properties as Cesium.PropertyBag);
    for (const [key, value] of Object.entries(data.props)) {
      try {
        if (bag.hasProperty(key)) {
          bag[key] = new Cesium.ConstantProperty(value);
        }
      } catch { /* ignore */ }
    }
  }

  // 更新选中信息
  if (selectedEntityInfo.value) {
    selectedEntityInfo.value.name = data.name;
  }

  editCount.value++;
  ElMessage.success('已保存');
}

function onPropertyDelete() {
  deleteSelected();
}

// ===== 撤销/重做 =====

/** 一条编辑记录，保存操作前后的完整状态以便恢复 */
interface UndoRecord {
  /** 'add': 撤销时删除 entity；'delete': 撤销时重建 entity */
  action: 'add' | 'delete';
  entityId: string;
  /** entity 类型（point / polygon） */
  entityKind: 'point' | 'polygon';
  /** JSON 序列化的重建参数 */
  snapshot: Record<string, unknown>;
}

const undoStack = ref<UndoRecord[]>([]);
const redoStack = ref<UndoRecord[]>([]);
const canUndo = computed(() => undoStack.value.length > 0);
const canRedo = computed(() => redoStack.value.length > 0);

function pushUndo(record: UndoRecord) {
  undoStack.value.push(record);
  // 新操作清空重做栈
  redoStack.value = [];
}

function undo() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const record = undoStack.value.pop();
  if (!record) return;

  if (record.action === 'add') {
    // 撤销"添加"：删除 entity
    removeEntity(viewer, record.entityId);
    if (selectedEntityId.value === record.entityId) clearSelection();
  } else if (record.action === 'delete') {
    // 撤销"删除"：重建 entity
    const restored = restoreFromSnapshot(viewer, record);
    if (restored) {
      redoStack.value.push(record); // 重建的记录交给 redo
      // 压回 undo 栈，让 redo 可以再 undo
      undoStack.value.push({
        action: 'add',
        entityId: record.entityId,
        entityKind: record.entityKind,
        snapshot: record.snapshot,
      });
    }
  } else {
    return;
  }

  redoStack.value.push(record);
  editCount.value++;
  ElMessage.success('已撤销');
}

function redo() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const record = redoStack.value.pop();
  if (!record) return;

  if (record.action === 'delete') {
    // 重做"删除"：删除 entity
    removeEntity(viewer, record.entityId);
    if (selectedEntityId.value === record.entityId) clearSelection();
  } else if (record.action === 'add') {
    // 重做"添加"：重建 entity
    restoreFromSnapshot(viewer, record);
  }

  undoStack.value.push(record);
  editCount.value++;
  ElMessage.success('已重做');
}

/** 从快照重建 entity */
function restoreFromSnapshot(viewer: Cesium.Viewer, record: UndoRecord): Cesium.Entity | null {
  const s = record.snapshot;
  if (record.entityKind === 'point') {
    const coord: GeoCoordinate = { lon: s.lon as number, lat: s.lat as number, altitude_m: s.altitude_m as number };
    const entity = createPointEntity(viewer, {
      id: record.entityId,
      position: coord,
      color: Cesium.Color.fromCssColorString(s.color as string || '#4169E1'),
      label: s.name as string || undefined,
    });
    return entity;
  } else if (record.entityKind === 'polygon') {
    const positions = (s.positions as { lon: number; lat: number; altitude_m?: number }[]).map(
      (p) => ({ lon: p.lon, lat: p.lat, altitude_m: p.altitude_m ?? 0 } as GeoCoordinate),
    );
    const entity = createPolygonEntity(viewer, {
      id: record.entityId,
      positions,
      fillColor: Cesium.Color.fromCssColorString(s.fillColor as string || '#FF000040'),
      outlineColor: Cesium.Color.fromCssColorString(s.outlineColor as string || '#FF0000'),
      name: s.name as string || undefined,
    });
    return entity;
  }
  return null;
}

/** 创建实体快照 */
function snapshotEntity(entity: Cesium.Entity, kind: 'point' | 'polygon'): Record<string, unknown> {
  const s: Record<string, unknown> = { kind };
  if (kind === 'point') {
    const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
    if (pos) {
      const c = Cesium.Cartographic.fromCartesian(pos);
      s.lon = Cesium.Math.toDegrees(c.longitude);
      s.lat = Cesium.Math.toDegrees(c.latitude);
      s.altitude_m = c.height;
    }
    if (entity.point?.color) {
      s.color = (entity.point.color as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now())?.toCssColorString();
    }
    if (entity.label?.text) {
      s.name = (entity.label.text as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now());
    }
  } else if (kind === 'polygon') {
    if (entity.name) s.name = entity.name;
    const hierarchy = (entity.polygon?.hierarchy as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now()) as Cesium.PolygonHierarchy;
    if (hierarchy?.positions) {
      s.positions = hierarchy.positions.map((p: Cesium.Cartesian3) => {
        const c = Cesium.Cartographic.fromCartesian(p);
        return { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: c.height };
      });
    }
    if (entity.polygon?.material) {
      s.fillColor = (entity.polygon.material as Cesium.ColorMaterialProperty)?.color?.getValue(Cesium.JulianDate.now())?.toCssColorString();
    }
    if (entity.polygon?.outlineColor) {
      s.outlineColor = (entity.polygon.outlineColor as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now())?.toCssColorString();
    }
  }
  return s;
}

// ===== 图层联动 =====
watch(
  () => ({ ...scenarioStore.layerVisibility }),
  (layers) => {
    const viewer = mapRef.value?.getViewer();
    if (!viewer) return;
    for (const [layer, prefix] of Object.entries(LAYER_TO_PREFIX)) {
      const visible = (layers as Record<string, boolean>)[layer];
      if (visible !== undefined) {
        setEntityVisibility(viewer, prefix, visible);
      }
    }
  },
  { deep: true },
);

// ===== 键盘快捷键 =====
function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (isDrawing.value) {
      cancelDrawing();
      return;
    }
    tool.value = null;
    placingType.value = null;
    quickCreateVisible.value = false;
    polygonDialogVisible.value = false;
    clearSelection();
  }
  if (e.key === 'Enter' && isDrawing.value) {
    e.preventDefault();
    closePolygon();
  }
  if (e.ctrlKey && e.key === 'z') {
    e.preventDefault();
    undo();
  }
  if (e.ctrlKey && e.key === 'y') {
    e.preventDefault();
    redo();
  }
}

// ===== 初始化 =====
document.addEventListener('keydown', onKeyDown);

onUnmounted(() => {
  document.removeEventListener('keydown', onKeyDown);
  endDrawing();
});

// ===== 默认名称 =====
function getDefaultName(type: string): string {
  const map: Record<string, string> = {
    warehouse: '新仓库',
    customer: '新客户点',
    landing: '新起降点',
    rendezvous: '新汇合点',
  };
  return map[type] || '新对象';
}

function onQuickCreateClosed() {
  quickCreateVisible.value = false;
  placingType.value = null;
}

function onPolygonDialogClosed() {
  polygonDialogVisible.value = false;
  cancelDrawing();
}
</script>

<style scoped>
.map-editor-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: #e8f4fd;
  border-bottom: 1px solid #d4e8f5;
  flex-shrink: 0;
  flex-wrap: wrap;
}
.tool-group {
  display: flex;
  gap: 4px;
}
.scene-bar {
  gap: 6px;
}
.tool-status {
  margin-left: auto;
  display: flex;
  gap: 6px;
}
.editor-body {
  display: flex;
  flex: 1;
  overflow: hidden;
}
.map-area {
  flex: 1;
  position: relative;
  min-width: 0;
}
.map-overlay-bottom {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1;
  background: rgba(255, 255, 255, 0.95);
  border: 1px solid #409EFF;
  border-radius: 6px;
  padding: 8px 20px;
  font-size: 13px;
  color: #606266;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
}
.map-overlay-bottom strong {
  color: #409EFF;
}
.panel-resizer {
  width: 4px;
  flex-shrink: 0;
  cursor: col-resize;
  background: #d4e8f5;
  transition: background 0.15s;
}
.panel-resizer:hover {
  background: #409eff;
}
.property-panel {
  width: 280px;
  flex-shrink: 0;
  overflow-y: auto;
  background: #e8f4fd;
  border-left: 1px solid #d4e8f5;
  padding: 12px;
}
.property-panel.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.property-panel.placeholder p {
  font-size: 13px;
  color: #909399;
  margin: 0;
}
.property-panel.placeholder .hint {
  font-size: 12px;
  color: #c0c4cc;
}
.vertex-count {
  font-size: 13px;
  color: #606266;
  padding: 8px 0 0;
  border-top: 1px solid #e4e7ed;
  margin-top: -4px;
}
.vertex-count strong {
  color: #303133;
}
.map-overlay-bottom.drawing {
  display: flex;
  align-items: center;
}
</style>
