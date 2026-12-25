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
      <el-divider direction="vertical" />
      <div class="tool-group">
        <el-button size="small" :disabled="!loadedScenarioId" @click="openOsmPanel">
          <el-icon><MapLocation /></el-icon>
          导入真实地图
        </el-button>
        <el-button size="small" @click="focusLoadedScenario">
          <el-icon><Aim /></el-icon>
          回到场景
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
          :lon="DEFAULT_CENTER.lon"
          :lat="DEFAULT_CENTER.lat"
          :altitude_m="DEFAULT_VIEW_ALTITUDE_M"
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

        <!-- 真实地图（OSM）导入面板：浮在地图上而非用抽屉，否则遮罩会挡住框选 -->
        <div v-if="osmPanelVisible" class="osm-float-panel">
          <div class="osm-float-header">
            <span>导入真实地图（OSM）</span>
            <el-button size="small" text @click="osmPanelVisible = false">
              <el-icon><Close /></el-icon>
            </el-button>
          </div>
          <div class="osm-float-body">
            <OsmImportPanel
              v-if="loadedScenarioId"
              ref="osmPanelRef"
              :scenario-id="loadedScenarioId"
              :viewer="osmViewer"
              @imported="onOsmImported"
              @draw-change="onOsmDrawChange"
            />
            <el-empty v-else description="请先在左上角选择一个场景" :image-size="60" />
          </div>
        </div>
      </div>

      <!-- 属性面板拖拽分隔条 -->
      <div class="panel-resizer" @mousedown="startPanelResize"></div>

      <!-- 属性面板 -->
      <div class="property-dock" :style="{ width: panelWidth + 'px' }" v-if="selectedEntityId && selectedEntityInfo">
        <PropertyPanel
          :entity-id="selectedEntityId"
          :entity-name="selectedEntityInfo.name"
          :entity-type="selectedEntityInfo.type"
          :entity-props="selectedEntityInfo.props"
          :saving="propertySaving"
          @save="onPropertySave"
          @delete="onPropertyDelete"
          @cancel="clearSelection"
        />
      </div>
      <div class="property-dock placeholder" :style="{ width: panelWidth + 'px' }" v-else>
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
        <!-- 禁飞区没有高度上限：后端算法把它当无限高度的平面区域处理，
             这里以前有个「高度上限」输入框，填了也不生效，已去掉 -->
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
import { MapLocation, User, Flag, Connection, Delete, InfoFilled, Upload, Close, Aim } from '@element-plus/icons-vue';
import * as Cesium from 'cesium';
import CesiumMap from '@/components/map/CesiumMap.vue';
import PropertyPanel from '@/components/common/PropertyPanel.vue';
import OsmImportPanel from '@/components/map/OsmImportPanel.vue';
import { useScenarioStore } from '@stores/index';
import type { InteractionMode } from '@/components/map/CesiumMap.vue';
import type { GeoCoordinate, MapObjectType, MapObject } from '@/types/index';
import type { ScenarioPackage, ObjectsLayerData, MapImportResult } from '@/types/index';
import {
  createPointEntity,
  createPolygonEntity,
  createPolylineEntity,
  DEFAULT_VIEW_ALTITUDE_M,
  focusOnBounds,
  layersBounds,
  updateEntityLabel,
  removeEntity,
  highlightEntity,
  setEntityVisibility,
  removeAllEntities,
  LAYER_COLORS,
  parseEntityPrefix,
} from '@/utils/cesium-helpers';
import { DEFAULT_CENTER } from '@/utils/coord';
import { getScenarios, getObjects, createObject, updateObject, deleteObject, createScenario } from '@api/index';

// ===== 场景加载 / 保存 =====
const scenarioList = ref<ScenarioPackage[]>([]);
const loadedScenarioId = ref<string | null>(null);
/** 已加载对象，供「回到场景」按钮重新框选 */
const loadedLayers = ref<ObjectsLayerData | null>(null);
const saving = ref(false);
const saveStatus = ref('');
const saveStatusType = ref<'success' | 'error' | 'warning' | 'info'>('success');

// ===== 真实地图（OSM）导入 =====
const osmPanelVisible = ref(false);
/** 面板打开时抓一次 viewer；CesiumMap 的 viewer 实例在页面生命周期内是稳定的 */
const osmViewer = ref<Cesium.Viewer | null>(null);
const osmPanelRef = ref<InstanceType<typeof OsmImportPanel> | null>(null);

function openOsmPanel(): void {
  osmViewer.value = mapRef.value?.getViewer() ?? null;
  osmPanelVisible.value = true;
}

/**
 * 框选期间清掉「放置对象」工具。
 * Cesium 在拖拽结束（LEFT_UP）时仍会补发一次 click，若此时有工具在手上会顺手放出一个对象。
 */
function onOsmDrawChange(drawing: boolean): void {
  if (drawing) tool.value = null;
}

/**
 * 导入成功后重新拉取对象重绘地图（道路/建筑就在其中），
 * 再把导入范围矩形画回去——重绘会清掉全部 Entity，否则框会消失。
 */
async function onOsmImported(_result: MapImportResult): Promise<void> {
  if (loadedScenarioId.value) await onScenarioChange(loadedScenarioId.value);
  osmPanelRef.value?.redrawBboxPreview();
}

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

/** 工具栏「回到场景」：重新框到已加载的对象上，没加载场景就回到默认中心 */
function focusLoadedScenario(): void {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;
  focusOnBounds(viewer, loadedLayers.value ? layersBounds(loadedLayers.value) : null);
}

/** 地图上还没写进后端的本地对象数量（本地 id 带 -local-，且没回填过后端 id） */
function countUnsavedEntities(viewer: Cesium.Viewer): number {
  let count = 0;
  for (const entity of viewer.entities.values) {
    if (!String(entity.id).includes('-local-')) continue;
    if (readEntityProperty(entity, 'backendId')) continue;
    count++;
  }
  return count;
}

async function onScenarioChange(scenarioId: string | null) {
  const viewer = mapRef.value?.getViewer();

  // 清空下拉框：把上一个场景从地图和编辑态里一起撤掉。
  // 以前这里直接 return，画面上还留着上一个场景的对象，属性面板和「已编辑 N 处」也不复位。
  if (!scenarioId) {
    cancelDrawing();
    placingType.value = null;
    if (viewer) {
      removeAllEntities(viewer);
      focusOnBounds(viewer, null); // 没有数据可框，回到默认中心（上海）
    }
    loadedLayers.value = null;
    editCount.value = 0;
    clearSelection();
    resetEditHistory();
    saveStatus.value = '';
    return;
  }

  if (!viewer) return;

  // 切换场景会把地图推平重画。如果上面还有没存进后端的对象，它们会一起消失，
  // 而它们又不属于任何一个场景，重新拉取也回不来——先告诉用户一声。
  const unsaved = countUnsavedEntities(viewer);
  if (unsaved > 0) {
    ElMessage.warning(`切换场景会清空地图，${unsaved} 个还没保存进场景的对象会丢失`);
  }

  removeAllEntities(viewer);
  editCount.value = 0;
  clearSelection();
  // 撤销栈里的 entityId 属于上一个场景，留着会在「撤销」时把旧对象重建到新场景里
  resetEditHistory();

  try {
    const res = await getObjects(scenarioId);
    const body = res.data as unknown as Record<string, unknown>;
    let layers: ObjectsLayerData;

    if (body && 'data' in body && 'code' in body) {
      layers = (body.data as ObjectsLayerData) || {} as ObjectsLayerData;
    } else {
      layers = body as unknown as ObjectsLayerData;
    }

    // 请求期间用户又切走/清空了场景：这批数据已过期，画上去就成了「没选场景却有对象」
    if (loadedScenarioId.value !== scenarioId) return;

    renderBackendObjects(viewer, layers);
    loadedLayers.value = layers;
    // 跟着数据走：以前只渲染不移动相机，选了上海的场景镜头还停在北京，画面上什么都没有
    const bounds = layersBounds(layers);
    if (bounds) focusOnBounds(viewer, bounds);
    saveStatus.value = '已加载';
    saveStatusType.value = 'success';
  } catch (e) {
    console.warn('[MapEditor] 加载对象失败:', e);
    ElMessage.error('加载场景对象失败');
  }
}

/**
 * 把后端对象自带的 properties 挂回 entity。
 *
 * 之前渲染时整个丢掉了 properties，导致限高区的 min/max 高度、禁飞区的生效时间
 * 这类「只有后端才知道」的属性在前端完全看不见，选中对象时属性面板只能显示默认值，
 * 再把对象存回去时这些字段也就跟着丢了。
 */
function attachBackendProperties(entity: Cesium.Entity, obj: MapObject) {
  const bag = new Cesium.PropertyBag();
  entity.properties = bag;

  for (const [key, value] of Object.entries(obj.properties ?? {})) {
    if (value === null || value === undefined) continue;
    // 生效时间后端存的是 { start, end } 一个对象，前端用两个控件分开填
    if (key === 'active_window' && typeof value === 'object') {
      const win = value as { start?: string; end?: string };
      if (win.start) bag.addProperty('active_start', win.start);
      if (win.end) bag.addProperty('active_end', win.end);
      continue;
    }
    bag.addProperty(key, value);
  }

  // 记住后端 id：本地 entity id 前面拼了类型前缀，删改时要靠它还原出后端那一条
  bag.addProperty('backendId', obj.id);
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
      let entity: Cesium.Entity | undefined;

      if (obj.position) {
        entity = createPointEntity(viewer, {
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
        entity = createPolygonEntity(viewer, {
          id: `${cfg.prefix}-${obj.id}`,
          positions: obj.polygon,
          fillColor,
          outlineColor,
          name: obj.name || undefined,
        });
      }

      if (!entity) continue;
      attachBackendProperties(entity, obj);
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
  // 双击会并发跑两遍 doSaveObjects：两个循环都读到同一个还没回填 backendId 的对象，
  // 于是各自 POST 一次，后端出现两份。这里既挡住重入，也让按钮转起来。
  if (saving.value) return;

  if (loadedScenarioId.value) {
    saving.value = true;
    doSaveObjects();
    return;
  }
  saveNameForm.name = `手动编辑 - ${new Date().toLocaleString('zh-CN')}`;
  saveNameDialogVisible.value = true;
}

/**
 * 新建场景时模板自带对象的分布尺度（km）。
 *
 * 取 1 是为了对齐「真实地图」的默认框选范围（OsmImportPanel 的 spanKm 默认 1），
 * 让模板生成的仓库/客户/起降点落在随后导入的 OSM 区域上，而不是散到几公里外。
 */
const NEW_SCENARIO_TEMPLATE_RANGE_KM = 1;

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
      // center_lon / center_lat 必须成对传。后端的 template_objects() 对两者各自兜底，
      // 而 city 模板的内置中心是北京 (116.397, 39.908)——parameters 传空对象就等于把
      // 整套模板对象（仓库、客户、道路、建筑、禁飞区）都生成在北京。
      // 导入 OSM 是「替换 source=openstreetmap 的对象」，不会删掉这些北京对象，
      // 于是同一个场景里同时存在北京和上海两套几何：取景范围被撑到 1000+ km，
      // 镜头飞到上百万米高、中心落在山东一带。这里显式给出上海中心。
      parameters: {
        center_lon: DEFAULT_CENTER.lon,
        center_lat: DEFAULT_CENTER.lat,
        map_range_km: NEW_SCENARIO_TEMPLATE_RANGE_KM,
      },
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

/**
 * 「保存」按钮：把地图上的本地对象同步到后端。
 *
 * 这里以前是 autoSaveCreate 之外的另一套 body 拼装，两个毛病：
 * 一是不带 properties，限高区这类必须带 min/max_height_m 的对象一律被后端拒绝；
 * 二是只按 `-local-` 前缀判断「新对象」，而自动保存过的对象 id 仍然是这个形式，
 * 再点保存就会把它们重复 POST 一遍，后端出现两份。现在按 backendId 区分：
 * 没有的才创建，已有的走 PATCH 更新。
 */
async function doSaveObjects() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer || !loadedScenarioId.value) {
    saving.value = false;
    return;
  }

  let created = 0;
  let updated = 0;
  /** 保存失败的对象名 + 原因。只说「3 个失败」等于没说，用户不知道该去修哪个 */
  const failed: string[] = [];

  try {
    for (let i = 0; i < viewer.entities.values.length; i++) {
      const entity = viewer.entities.values[i];
      const entityId = entity.id as string;
      const label = entity.name || entityId;

      if (entityId.startsWith('__')) continue;
      if (!entityId.includes('-local-')) continue;

      const prefix = parseEntityPrefix(entityId);
      const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
      if (!objectType) continue;

      try {
        const body = buildObjectBody(entity);
        const problem = validateObjectBody(objectType, body);
        if (problem) {
          failed.push(`${label}（${problem}）`);
          continue;
        }

        const backendId = resolveBackendId(entity);
        if (backendId) {
          // 已经存过了，说明保存之后又改过，整体覆盖回去
          await updateObject(loadedScenarioId.value, objectType, backendId, body);
          updated++;
        } else {
          const res = await createObject(loadedScenarioId.value, objectType, body);
          const payload = res.data as unknown as { data?: { id?: string }; id?: string };
          const newId = payload?.data?.id ?? payload?.id;
          if (newId) {
            entity.properties = entity.properties ?? new Cesium.PropertyBag();
            (entity.properties as Cesium.PropertyBag).addProperty('backendId', newId);
          }
          created++;
        }
      } catch {
        failed.push(label);
      }
    }
  } finally {
    // 循环里任何意外都不能让按钮一直转
    saving.value = false;
  }

  const parts: string[] = [];
  if (created > 0) parts.push(`新建 ${created} 个`);
  if (updated > 0) parts.push(`更新 ${updated} 个`);

  if (failed.length > 0) {
    parts.push(`${failed.length} 个失败：${failed.join('、')}`);
    saveStatus.value = parts.join('，');
    saveStatusType.value = 'warning';
  } else {
    saveStatus.value = parts.length > 0 ? `已保存（${parts.join('，')}）` : '没有需要保存的改动';
    saveStatusType.value = 'success';
    onScenarioChange(loadedScenarioId.value);
  }
}

// ===== 创建时自动保存 =====
/**
 * entity.properties 里属于前端编辑态、或已由 position/polygon 承载的字段，
 * 提交给后端前要剔除，否则会污染后端数据。
 */
const INTERNAL_PROPERTY_KEYS = new Set([
  'editorType', // 前端编辑态标记
  'objectName', // 名称由 body.name 承载
  'backendId', // 后端 id，由 URL 承载
  'active_window', // 由 active_start / active_end 推导后提交
  'active_start',
  'active_end',
  'lon',
  'lat',
  'altitude_m', // 坐标由 position / polygon 承载
]);

/** 需要多边形（≥3 点）的对象类型 */
const POLYGON_OBJECT_TYPES = new Set<MapObjectType>([
  'no_fly_zones',
  'height_zones',
  'buildings',
  'disturbance_zones',
]);

/** 需要 position 的点对象类型 */
const POINT_OBJECT_TYPES = new Set<MapObjectType>([
  'warehouses',
  'customers',
  'landing_points',
  'rendezvous_points',
]);

/**
 * 生效时间：前端是两个控件 active_start / active_end，后端要的是 active_window 对象。
 * 两个都填了才提交；只填一头保留成不完整的对象，交给校验去报错，不静默丢弃；
 * 两个都空表示「始终生效」，不提交这个字段（后端 PATCH 是整体替换，不提交即清除）。
 */
function toActiveWindow(source: Record<string, unknown>): Record<string, unknown> {
  const start = source.active_start;
  const end = source.active_end;
  if (typeof start === 'string' && typeof end === 'string' && start && end) {
    return { active_window: { start, end } };
  }
  if (start || end) return { active_window: { start: start || '', end: end || '' } };
  return {};
}

/** 从 entity 收集要提交的 properties（剔除前端内部字段） */
function collectSubmitProperties(entity: Cesium.Entity): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const bag = entity.properties as Cesium.PropertyBag | undefined;
  if (!bag) return out;

  for (const name of bag.propertyNames ?? []) {
    if (INTERNAL_PROPERTY_KEYS.has(name)) continue;
    try {
      const value = (bag[name] as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now());
      if (value !== undefined && value !== null) out[name] = value;
    } catch {
      /* 取不到就跳过 */
    }
  }

  Object.assign(
    out,
    toActiveWindow({
      active_start: readEntityProperty(entity, 'active_start'),
      active_end: readEntityProperty(entity, 'active_end'),
    }),
  );

  return out;
}

/**
 * 还原 entity 对应的后端对象 id。
 *
 * 新建的对象本地 id 形如 `heightlimit-local-1699…`，创建成功后后端返回的真实 id
 * 记在 properties.backendId 上；从后端加载的对象则直接用本地 id 去掉类型前缀。
 * 返回 null 表示这个对象还没存到后端。
 */
function resolveBackendId(entity: Cesium.Entity): string | null {
  const recorded = readEntityProperty(entity, 'backendId');
  if (typeof recorded === 'string' && recorded) return recorded;
  if (entity.id.includes('-local-')) return null;
  const prefix = parseEntityPrefix(entity.id);
  if (!prefix) return null;
  return entity.id.slice(prefix.length + 1);
}

/** 读 entity.properties 上的单个值 */
function readEntityProperty(entity: Cesium.Entity, key: string): unknown {
  try {
    const bag = entity.properties as Cesium.PropertyBag | undefined;
    if (!bag || !bag.hasProperty(key)) return undefined;
    return (bag[key] as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now());
  } catch {
    return undefined;
  }
}

/**
 * 校验 properties 本身（与几何无关），供提交前和属性面板保存前共用。
 *
 * 规则与 backend/app/application.py 的 validate_object 保持一致。
 */
function validateProperties(
  objectType: MapObjectType,
  properties: Record<string, unknown>,
): string | null {
  if (objectType === 'height_zones') {
    const min = Number(properties.min_height_m);
    const max = Number(properties.max_height_m);
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return '请填写最低高度和最高高度';
    }
    if (min < 0) return '最低高度不能为负数';
    if (max <= min) return `最高高度 (${max} m) 必须大于最低高度 (${min} m)`;
  }

  const window = properties.active_window as { start?: string; end?: string } | undefined;
  if (window) {
    if (!window.start || !window.end) return '生效时间需要同时填写开始和结束';
    if (String(window.end) <= String(window.start)) return '生效结束时间必须晚于开始时间';
  }

  return null;
}

/**
 * 提交前的本地校验。
 *
 * 后端对不合法的地图对象只会返回一个笼统的 SCENARIO_ERROR，前端拿到的是
 * 「场景或地图对象不符合规则」，用户根本不知道是哪个字段不对。这里按后端
 * validate_object 的规则先拦一遍，把具体原因直接说出来。
 */
function validateObjectBody(
  objectType: MapObjectType,
  body: Record<string, unknown>,
): string | null {
  const properties = (body.properties ?? {}) as Record<string, unknown>;
  const polygon = body.polygon as unknown[] | undefined;

  if (!String(body.name ?? '').trim()) {
    return '名称不能为空';
  }

  // 圆形禁飞区走的是另一条路径：有 radius_m 时后端只认「位置 + 正半径」，
  // 不要求 polygon。少了这一条会把合法对象误判成缺顶点。
  if (objectType === 'no_fly_zones' && properties.radius_m !== undefined) {
    if (!body.position) return '圆形禁飞区需要中心坐标';
    if (!(Number(properties.radius_m) > 0)) return '圆形禁飞区半径必须大于 0';
    return validateProperties(objectType, properties);
  }

  if (POLYGON_OBJECT_TYPES.has(objectType) && (!polygon || polygon.length < 3)) {
    return '多边形至少需要 3 个顶点';
  }
  if (objectType === 'roads' && (!polygon || polygon.length < 2)) {
    return '道路至少需要 2 个顶点';
  }
  if (POINT_OBJECT_TYPES.has(objectType) && !body.position) {
    return '缺少位置坐标';
  }

  return validateProperties(objectType, properties);
}

/** 由 entity 组装提交给后端的 body */
function buildObjectBody(entity: Cesium.Entity): Record<string, unknown> {
  const body: Record<string, unknown> = { name: entity.name || entity.id };

  if (entity.position) {
    const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
    if (pos) {
      const c = Cesium.Cartographic.fromCartesian(pos);
      body.position = { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: cleanAltitude(c.height) };
    }
  }
  if (entity.polygon?.hierarchy) {
    const hierarchy = (entity.polygon.hierarchy as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now()) as Cesium.PolygonHierarchy;
    if (hierarchy?.positions) {
      body.polygon = hierarchy.positions.map((p: Cesium.Cartesian3) => {
        const c = Cesium.Cartographic.fromCartesian(p);
        return { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: cleanAltitude(c.height) };
      });
    }
  }

  const properties = collectSubmitProperties(entity);
  if (Object.keys(properties).length > 0) body.properties = properties;

  return body;
}

async function autoSaveCreate(entityId: string, prefix: string, undoRecord?: UndoRecord) {
  const scenarioId = loadedScenarioId.value;
  if (!scenarioId) {
    // 以前这里是静默 return：对象画在地图上了，后端却没有，切到别的页面也查不到，
    // 用户完全不知道发生了什么。必须说清楚它现在只活在浏览器内存里。
    saveStatus.value = '未关联场景';
    saveStatusType.value = 'warning';
    ElMessage.warning(
      '对象只画到了地图上，还没有存进任何场景：请先在左上角选择场景，或点「保存」新建一个场景，否则刷新后会丢失',
    );
    return;
  }
  const objectType = PREFIX_TO_OBJECT_TYPE[prefix];
  if (!objectType) return;

  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const entity = viewer.entities.getById(entityId);
  if (!entity) return;

  const body = buildObjectBody(entity);

  const problem = validateObjectBody(objectType, body);
  if (problem) {
    saveStatus.value = '未保存';
    saveStatusType.value = 'error';
    ElMessage.warning(`${body.name}：${problem}`);
    return;
  }

  try {
    const res = await createObject(scenarioId, objectType, body);

    const payload = res.data as unknown as { data?: { id?: string }; id?: string };
    const backendId = payload?.data?.id ?? payload?.id;

    // 请求期间用户可能已经撤销了这次创建（记录从栈里弹走、entity 从地图移除）。
    // 引用比较能识别出来——撤销后即使重做重建，也是一个新的 Entity 对象。
    // 这时刚建好的后端记录没人接管，必须自己删掉，否则后端留下一条幽灵数据，
    // 下次「保存」重新拉取时它又会回到地图上。
    if (viewer.entities.getById(entityId) !== entity) {
      if (backendId) deleteObject(scenarioId, objectType, backendId).catch(() => {});
      return;
    }

    // 记下后端返回的真实 id。本地 entity 的 id 是前端拼的 `-local-` 临时 id，
    // 不记下来的话，之后删除/修改这个对象都作用不到服务端，服务端会残留数据。
    if (backendId) {
      entity.properties = entity.properties ?? new Cesium.PropertyBag();
      (entity.properties as Cesium.PropertyBag).addProperty('backendId', backendId);

      // 回填到撤销记录：否则「新建 → 撤销」只把 entity 从地图上拿掉，
      // 后端那条还留着，刷新页面又冒出来。快照也一并补上，供重做时还原。
      if (undoRecord) {
        undoRecord.backendId = backendId;
        const snapshotProps = (undoRecord.snapshot.properties ??= {}) as Record<string, unknown>;
        snapshotProps.backendId = backendId;
      }
    }

    saveStatus.value = '已保存';
    saveStatusType.value = 'success';
  } catch {
    saveStatus.value = '保存失败';
    saveStatusType.value = 'error';
    ElMessage.error(
      `${body.name} 没能存进场景，现在只在地图上，刷新后会丢失（具体原因见上面的提示）`,
    );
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

/**
 * 拾取点的高度收口。
 * Cesium 用深度缓冲 + 椭球反算高度，无地形时也拿不到干净的 0，会得到 ±1e-10 这种浮点噪声；
 * 负值会被后端 altitude_m >= 0 的校验直接拒绝（422），对象根本存不进去。
 * 所以凡是要写进后端的坐标，一律先过这里。
 */
function cleanAltitude(height: number | null | undefined): number {
  if (height == null || !Number.isFinite(height)) return 0;
  // ±1 米以内视为地面（浮点噪声），其余保留一位小数并夹到非负
  if (height > -1 && height < 1) return 0;
  return Math.max(0, Math.round(height * 10) / 10);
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
/** 属性面板的保存请求进行中（落库要等后端返回） */
const propertySaving = ref(false);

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
    altitude_m: cleanAltitude(_cartographic.height),
  };

  placingType.value = tool.value;
  placingCoord.value = coord;
  quickCreateForm.value = {
    name: getDefaultName(tool.value),
    capacity: 100,
    default_demand: 5,
    altitude_m: cleanAltitude(_cartographic.height),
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
    max_height_m: 300,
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
  // 高度范围只有限高区才有意义；禁飞区填了会被原样提交给后端，多出个无用字段
  if (type === 'height') {
    entity.properties.addProperty('min_height_m', polygonForm.value.min_height_m);
    entity.properties.addProperty('max_height_m', polygonForm.value.max_height_m);
  }
  if (polygonForm.value.active_start) {
    entity.properties.addProperty('active_start', polygonForm.value.active_start);
  }
  if (polygonForm.value.active_end) {
    entity.properties.addProperty('active_end', polygonForm.value.active_end);
  }

  // 记录撤销（保存成功后会把后端 id 回填进这条记录）
  const undoRecord = pushUndo({ action: 'add', entityId: entityId, entityKind: 'polygon', snapshot: snapshotEntity(entity, 'polygon') });

  editCount.value++;
  polygonDialogVisible.value = false;
  drawingVertices.value = [];
  placingType.value = null;
  // 注意措辞：这里只是画到了地图上，是否存进场景由 autoSaveCreate 决定，
  // 说「已创建」会让人以为已经存好了
  ElMessage.success(`${polygonForm.value.name || '对象'} 已添加到地图`);

  selectEntity(entity);
  autoSaveCreate(entityId, prefix, undoRecord);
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
    altitude_m: cleanAltitude(quickCreateForm.value.altitude_m || placingCoord.value!.altitude_m),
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
  entity.properties.addProperty('altitude_m', cleanAltitude(quickCreateForm.value.altitude_m));
  if (type === 'warehouse' || type === 'landing') {
    // 起降点的容量弹窗里能填，以前却只写了仓库的，填了等于白填
    entity.properties.addProperty('capacity', quickCreateForm.value.capacity);
  }
  if (type === 'customer') {
    entity.properties.addProperty('default_demand', quickCreateForm.value.default_demand);
  }

  // 记录编辑（保存成功后会把后端 id 回填进这条记录）
  const undoRecord = pushUndo({ action: 'add', entityId: entityId, entityKind: 'point', snapshot: snapshotEntity(entity, 'point') });
  editCount.value++;
  quickCreateVisible.value = false;
  placingType.value = null;

  ElMessage.success(`${quickCreateForm.value.name} 已创建`);

  // 选中 + 自动保存
  selectEntity(entity);
  autoSaveCreate(entityId, prefix, undoRecord);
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
    building: '建筑',
    road: '道路',
  };

  selectedEntityInfo.value = {
    name: (entity.name || entity.id) as string,
    type: prefix ? typeMap[prefix] || '未知' : '未知',
    props: collectEntityProps(entity),
  };
}

/**
 * 收集给属性面板显示的属性：entity.properties 的全部字段，
 * 再加上从 position 读出的经纬度和高度（点对象的坐标不在 properties 里）。
 */
function collectEntityProps(entity: Cesium.Entity): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const bag = entity.properties as Cesium.PropertyBag | undefined;
  if (bag) {
    for (const name of bag.propertyNames ?? []) {
      try {
        out[name] = (bag[name] as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now());
      } catch {
        /* ignore */
      }
    }
  }

  const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
  if (pos) {
    const carto = Cesium.Cartographic.fromCartesian(pos);
    out.lon = Cesium.Math.toDegrees(carto.longitude);
    out.lat = Cesium.Math.toDegrees(carto.latitude);
    out.altitude_m = cleanAltitude(carto.height);
  }

  return out;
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

    // 从后端也删除（仅限已保存的对象）
    const deletedId = selectedEntityId.value!;
    if (loadedScenarioId.value) {
      const prefix = parseEntityPrefix(deletedId);
      const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
      const backendId = entity ? resolveBackendId(entity) : null;
      if (objectType && backendId) {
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

/** 属性面板保存前的本地状态，供写库失败时回滚 */
interface EntityLocalState {
  name: string;
  props: Record<string, unknown>;
  position: Cesium.Cartesian3 | null;
  hadLabel: boolean;
  label: string;
}

function captureLocalState(entity: Cesium.Entity): EntityLocalState {
  return {
    name: entity.name ?? '',
    props: snapshotProperties(entity) ?? {},
    position:
      (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now()) ?? null,
    hadLabel: !!entity.label,
    label:
      ((entity.label?.text as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now()) as string) ??
      '',
  };
}

/**
 * 把 entity 还原成保存前的样子。
 *
 * 只改本地、不写后端的场景（校验没过、PATCH 报错）必须回滚，否则屏幕上显示的是
 * 新值、库里存的是旧值，用户以为改成功了，刷新一次又变回去。
 */
function rollbackLocalState(entity: Cesium.Entity, state: EntityLocalState) {
  entity.name = state.name;

  // 原来没有 label 的对象不要在回滚时凭空长出一个
  if (state.hadLabel) updateEntityLabel(entity, state.label);

  if (state.position) {
    entity.position = new Cesium.ConstantPositionProperty(state.position);
  }

  entity.properties = bagFromRecord(state.props);
}

/** 由普通对象构造 PropertyBag，跳过 undefined / null（Cesium 不接受空值） */
function bagFromRecord(source: Record<string, unknown>): Cesium.PropertyBag {
  const bag = new Cesium.PropertyBag();
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || value === null) continue;
    bag.addProperty(key, value);
  }
  return bag;
}

async function onPropertySave(data: { name: string; props: Record<string, unknown> }) {
  if (!selectedEntityId.value) return;
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const found = viewer.entities.getById(selectedEntityId.value);
  if (!found) return;
  // 显式标成 Entity：下面 revert 闭包里用得到，光靠 !found 的收窄在闭包里会失效
  const entity: Cesium.Entity = found;

  const prefix = parseEntityPrefix(entity.id);
  const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
  const backendId = resolveBackendId(entity);

  // 名字留空时 buildObjectBody 会退回用 entity.id 当名字提交，后端就多出一个
  // 叫 "warehouse-xxx" 的对象，这里直接拦住
  const name = data.name.trim();
  if (!name) {
    ElMessage.warning('名称不能为空');
    return;
  }

  // 建筑等参考图层不在 PREFIX_TO_OBJECT_TYPE 里，改了也存不下来，先说清楚
  if (!objectType) {
    ElMessage.info('该对象属于参考图层，不支持编辑');
    return;
  }

  // 先校验再改 entity。反过来的话校验不通过时地图上的对象已经被改掉了，
  // 后端却没变，画面和存下来的数据对不上。
  //
  // 几何用改之前的 body（面板改不到顶点），属性用合并后的，等价于改完之后再校验一次。
  const before = captureLocalState(entity);
  const problem = validateObjectBody(objectType, {
    ...buildObjectBody(entity),
    name,
    properties: {
      ...collectSubmitProperties(entity),
      ...data.props,
      ...toActiveWindow(data.props),
    },
  });
  if (problem) {
    ElMessage.warning(`${name}：${problem}`);
    return;
  }

  // entity.name 是提交给后端的名字，updateEntityLabel 只改地图上的标签文字，
  // 两个都要改，否则地图上显示新名字、存进后端的还是旧的
  entity.name = name;
  updateEntityLabel(entity, name);

  // 更新 entity 属性
  entity.properties = entity.properties ?? new Cesium.PropertyBag();
  const bag = entity.properties as Cesium.PropertyBag;
  for (const [key, value] of Object.entries(data.props)) {
    try {
      // 高度改的是点的海拔而不是 properties，否则面板里改了高度地图上不动
      if (key === 'altitude_m' && entity.position) {
        const pos = (entity.position as Cesium.ConstantPositionProperty)?.getValue(Cesium.JulianDate.now());
        if (pos) {
          const c = Cesium.Cartographic.fromCartesian(pos);
          entity.position = new Cesium.ConstantPositionProperty(
            Cesium.Cartesian3.fromRadians(c.longitude, c.latitude, cleanAltitude(value as number)),
          );
        }
        continue;
      }
      // 原来只更新已存在的字段，面板里新填的字段会被静默丢掉
      if (bag.hasProperty(key)) bag[key] = new Cesium.ConstantProperty(value);
      else bag.addProperty(key, value);
    } catch { /* ignore */ }
  }

  // 更新选中信息（props 也要刷，否则面板上改完高度还显示旧值）
  if (selectedEntityInfo.value) {
    selectedEntityInfo.value.name = name;
    selectedEntityInfo.value.props = collectEntityProps(entity);
  }

  editCount.value++;

  /** 保存失败：本地改动作废，退回保存前的样子 */
  function revert(message: string) {
    rollbackLocalState(entity, before);
    editCount.value--;
    if (selectedEntityInfo.value) {
      selectedEntityInfo.value.name = before.name;
      selectedEntityInfo.value.props = collectEntityProps(entity);
    }
    saveStatus.value = '保存失败';
    saveStatusType.value = 'error';
    ElMessage.warning(message);
  }

  if (!loadedScenarioId.value || !backendId) {
    // 没加载场景、或对象还没成功存到后端，只能改本地
    ElMessage.success('已保存到本地（未关联场景，刷新后会丢失）');
    return;
  }

  // 落库。PATCH 在后端是整体替换（name/geometry/properties 一起覆盖），
  // 所以必须发完整对象，只发改动的字段会把几何和其他属性一起抹掉。
  const body = buildObjectBody(entity);
  const bodyProblem = validateObjectBody(objectType, body);
  if (bodyProblem) {
    revert(`${name}：${bodyProblem}`);
    return;
  }

  propertySaving.value = true;
  try {
    await updateObject(loadedScenarioId.value, objectType, backendId, body);
    saveStatus.value = '已保存';
    saveStatusType.value = 'success';
    ElMessage.success('已保存');
  } catch {
    revert('保存失败，已还原为修改前的内容');
  } finally {
    propertySaving.value = false;
  }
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
  /**
   * 关联的后端对象 id。新建的对象在 pushUndo 时还没有（保存是异步的），
   * 由 autoSaveCreate 拿到后端 id 后回填。
   */
  backendId?: string;
  /** 对象所属场景。存下来而不是读 loadedScenarioId，切场景后撤销才不会动错场景 */
  scenarioId?: string;
}

const undoStack = ref<UndoRecord[]>([]);
const redoStack = ref<UndoRecord[]>([]);
const canUndo = computed(() => undoStack.value.length > 0);
const canRedo = computed(() => redoStack.value.length > 0);

/**
 * 清空撤销/重做栈。记录里的 entityId 属于刚刚那个场景，
 * 留着的话切换/清空场景后按「撤销」会把旧场景的对象重建回地图上（幽灵对象）。
 */
function resetEditHistory() {
  undoStack.value = [];
  redoStack.value = [];
}

function pushUndo(record: UndoRecord): UndoRecord {
  // 记下所属场景，撤销时要靠它去正确的场景里删/建后端对象
  if (loadedScenarioId.value) record.scenarioId = loadedScenarioId.value;
  undoStack.value.push(record);
  // 新操作清空重做栈
  redoStack.value = [];
  return record;
}

/**
 * entity.properties 的完整快照。
 *
 * 注意不能用 collectSubmitProperties：那个会剔掉 editorType 这类前端内部字段，
 * 而撤销/重做要求原样保真，还要带上 backendId。
 */
function snapshotProperties(entity: Cesium.Entity): Record<string, unknown> | undefined {
  const bag = entity.properties as Cesium.PropertyBag | undefined;
  if (!bag) return undefined;

  const out: Record<string, unknown> = {};
  for (const name of bag.propertyNames ?? []) {
    try {
      const value = (bag[name] as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now());
      if (value !== undefined && value !== null) out[name] = value;
    } catch {
      /* 取不到就跳过 */
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 把对象从地图上移除时，同步删掉后端的那一条。
 *
 * 不删的话「新建 → 撤销」只是地图上没了，后端还留着，刷新页面对象又回来。
 * 删完把记录里的 id 作废（快照里那份也一并清掉），否则重做重建时
 * 会拿着一个已经不存在的 id 去找后端。
 */
function deleteBackendObject(record: UndoRecord) {
  // 优先用记录里的 id；刚重建的对象如果异步保存还没回填完，退回从地图上的 entity 读
  const entity = mapRef.value?.getViewer()?.entities.getById(record.entityId) ?? null;
  const backendId = record.backendId ?? (entity ? resolveBackendId(entity) : null);

  if (record.scenarioId && backendId) {
    const prefix = parseEntityPrefix(record.entityId);
    const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
    if (objectType) {
      deleteObject(record.scenarioId, objectType, backendId).catch(() => {
        ElMessage.warning('对象已从地图移除，但服务端删除失败，刷新后可能会重新出现');
      });
    }
  }

  clearBackendId(entity, record);
}

/**
 * 清掉 entity 和撤销记录里那个已经失效的后端 id。
 *
 * 必须清干净：留着的话后续「保存」会拿着这个不存在的 id 去 PATCH，
 * 后端返回 404，对象就再也存不回去了。
 */
function clearBackendId(entity: Cesium.Entity | null, record: UndoRecord) {
  try {
    const bag = entity?.properties as Cesium.PropertyBag | undefined;
    if (bag?.hasProperty('backendId')) bag.removeProperty('backendId');
  } catch {
    /* ignore */
  }
  record.backendId = undefined;
  const snapshotProps = record.snapshot.properties as Record<string, unknown> | undefined;
  if (snapshotProps) delete snapshotProps.backendId;
}

function undo() {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  const record = undoStack.value.pop();
  if (!record) return;

  if (record.action === 'add') {
    // 撤销"添加"：先删掉后端的那条，再把 entity 从地图上拿掉
    deleteBackendObject(record);
    removeEntity(viewer, record.entityId);
    if (selectedEntityId.value === record.entityId) clearSelection();
  } else if (record.action === 'delete') {
    // 撤销"删除"：重建 entity
    const restored = restoreFromSnapshot(viewer, record);
    if (!restored) return;
    // 后端那条在删除时已经删掉了，重建后要重新建回服务端
    void syncRestoredToBackend(restored, record);
    // 压回 undo 栈，让 redo 可以再 undo
    undoStack.value.push({
      action: 'add',
      entityId: record.entityId,
      entityKind: record.entityKind,
      snapshot: record.snapshot,
      backendId: record.backendId,
      scenarioId: record.scenarioId,
    });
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
    // 重做"删除"：删掉后端那条，再删 entity
    deleteBackendObject(record);
    removeEntity(viewer, record.entityId);
    if (selectedEntityId.value === record.entityId) clearSelection();
  } else if (record.action === 'add') {
    // 重做"添加"：重建 entity，并重新建回服务端
    const restored = restoreFromSnapshot(viewer, record);
    if (restored) void syncRestoredToBackend(restored, record);
  }

  undoStack.value.push(record);
  editCount.value++;
  ElMessage.success('已重做');
}

/** 从快照重建 entity（含属性） */
function restoreFromSnapshot(viewer: Cesium.Viewer, record: UndoRecord): Cesium.Entity | null {
  const s = record.snapshot;
  let entity: Cesium.Entity | null = null;

  if (record.entityKind === 'point') {
    const coord: GeoCoordinate = { lon: s.lon as number, lat: s.lat as number, altitude_m: s.altitude_m as number };
    entity = createPointEntity(viewer, {
      id: record.entityId,
      position: coord,
      color: Cesium.Color.fromCssColorString(s.color as string || '#4169E1'),
      label: s.name as string || undefined,
    });
  } else if (record.entityKind === 'polygon') {
    const positions = (s.positions as { lon: number; lat: number; altitude_m?: number }[]).map(
      (p) => ({ lon: p.lon, lat: p.lat, altitude_m: p.altitude_m ?? 0 } as GeoCoordinate),
    );
    entity = createPolygonEntity(viewer, {
      id: record.entityId,
      positions,
      fillColor: Cesium.Color.fromCssColorString(s.fillColor as string || '#FF000040'),
      outlineColor: Cesium.Color.fromCssColorString(s.outlineColor as string || '#FF0000'),
      name: s.name as string || undefined,
    });
  }

  if (!entity) return null;

  // 不论快照里有没有属性，都要挂一个空的 bag：下游的
  // syncRestoredToBackend 会往里写 backendId，properties 为 undefined 会直接抛错
  const bag = new Cesium.PropertyBag();
  const properties = s.properties as Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(properties ?? {})) {
    // deleteBackendObject 会把 backendId 置成 undefined，别把这种空值塞回 bag
    if (value === undefined || value === null) continue;
    bag.addProperty(key, value);
  }
  entity.properties = bag;

  return entity;
}

/**
 * 撤销/重做把对象恢复回地图之后，把它重新建到后端。
 *
 * 恢复出来的 entity 带着旧的 backendId，但后端那条记录很可能已经在前面的
 * 删除操作里被删掉了（本地 id 相同不代表后端还在），所以这里重新 POST 一次，
 * 再把新的 id 记回 entity 和撤销记录，后续的删除/修改才找得到目标。
 */
async function syncRestoredToBackend(entity: Cesium.Entity, record: UndoRecord) {
  if (!record.scenarioId) return; // 当初就没存到后端（没加载场景）

  const prefix = parseEntityPrefix(entity.id);
  const objectType = prefix ? PREFIX_TO_OBJECT_TYPE[prefix] : null;
  if (!objectType) return;

  const body = buildObjectBody(entity);
  const problem = validateObjectBody(objectType, body);
  if (problem) {
    ElMessage.warning(`对象已恢复到地图，但未同步到服务端：${problem}`);
    return;
  }

  try {
    const res = await createObject(record.scenarioId, objectType, body);
    const payload = res.data as unknown as { data?: { id?: string }; id?: string };
    const backendId = payload?.data?.id ?? payload?.id;
    if (!backendId) return;

    (entity.properties as Cesium.PropertyBag).addProperty('backendId', backendId);
    record.backendId = backendId;
    // 快照也要更新，否则再撤销/重做一轮又会拿旧 id 去找后端
    const snapshotProps = (record.snapshot.properties ??= {}) as Record<string, unknown>;
    snapshotProps.backendId = backendId;
  } catch {
    // 同步失败：恢复出来的 entity 带着的是快照里那个「已经被删掉」的旧 id。
    // 不清掉的话，之后无论点「保存」还是属性面板保存都会拿它去 PATCH，永远 404，
    // 这个对象就再也建不回后端了。清掉后走 resolveBackendId 会得到 null，退回创建。
    clearBackendId(entity, record);
    ElMessage.warning('对象已恢复到地图，但同步到服务端失败，请重新保存');
  }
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
        return { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), altitude_m: cleanAltitude(c.height) };
      });
    }
    if (entity.polygon?.material) {
      s.fillColor = (entity.polygon.material as Cesium.ColorMaterialProperty)?.color?.getValue(Cesium.JulianDate.now())?.toCssColorString();
    }
    if (entity.polygon?.outlineColor) {
      s.outlineColor = (entity.polygon.outlineColor as Cesium.ConstantProperty)?.getValue(Cesium.JulianDate.now())?.toCssColorString();
    }
  }

  // 属性也要进快照：限高区的 min/max 高度、禁飞区的生效时间都在这里，
  // 不存的话撤销删除后重建出来的对象是残缺的，再保存一次就把后端数据抹了
  const properties = snapshotProperties(entity);
  if (properties) s.properties = properties;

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
/**
 * 全局快捷键。监听挂在 document 上，所以必须避开输入框：
 * 在属性面板里改名字时按 Ctrl+Z，本意是撤销这一格文字，却会触发地图的撤销，
 * 而撤销现在真的会去删后端对象。输入法组字过程中的按键同理，不算快捷键。
 */
function onKeyDown(e: KeyboardEvent) {
  if (e.isComposing) return;

  const target = e.target as HTMLElement | null;
  if (target) {
    const tag = target.tagName;
    const isTextField =
      tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    // Escape 放行：在输入框里按 Esc 期望的就是关掉弹窗或取消选中
    if (isTextField && e.key !== 'Escape') return;
  }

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
/* 真实地图导入面板：浮在地图右上角（不用抽屉，抽屉遮罩会挡住框选） */
.osm-float-panel {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 360px;
  max-height: calc(100% - 24px);
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.16);
  z-index: 10;
  overflow: hidden;
}
.osm-float-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 6px 14px;
  border-bottom: 1px solid #ebeef5;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.osm-float-body {
  padding: 12px 14px;
  overflow-y: auto;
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
/* 注意：类名不要用 .property-panel，否则 scoped 样式会连带作用到
   PropertyPanel 子组件的根元素上，导致内容溢出、右侧按钮被裁掉。 */
.property-dock {
  width: 280px;
  flex-shrink: 0;
  overflow-y: auto;
  background: #e8f4fd;
  border-left: 1px solid #d4e8f5;
  padding: 12px;
}
.property-dock.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.property-dock.placeholder p {
  font-size: 13px;
  color: #909399;
  margin: 0;
}
.property-dock.placeholder .hint {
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
