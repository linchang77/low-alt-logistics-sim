<template>
  <div class="template-generate">
    <!-- 左侧：地图预览 -->
    <div class="left-panel">
      <CesiumMap
        ref="mapRef"
        :lon="116.3974"
        :lat="39.9093"
        :altitude_m="10000"
      />
      <!-- 预览统计 -->
      <div class="preview-stats" v-if="previewStats">
        <span class="stat-item">仓库 {{ previewStats.warehouses ?? 0 }}</span>
        <span class="stat-item">客户点 {{ previewStats.customers ?? 0 }}</span>
        <span class="stat-item">起降点 {{ previewStats.landing_points ?? 0 }}</span>
      </div>
    </div>

    <!-- 右侧：参数面板 -->
    <div class="right-panel">
      <!-- 模板选择 -->
      <div class="section">
        <h3 class="section-title">选择模板</h3>
        <div class="template-cards">
          <div
            v-for="tpl in templates"
            :key="tpl.id"
            class="template-card"
            :class="{ selected: selectedTemplate?.id === tpl.id }"
            @click="selectTemplate(tpl)"
          >
            <div class="card-icon">{{ templateIcons[tpl.id] }}</div>
            <div class="card-name">{{ tpl.name }}</div>
            <div class="card-desc">{{ templateDescriptions[tpl.id] || '' }}</div>
          </div>
        </div>
      </div>

      <!-- 参数配置 -->
      <div class="section" v-if="selectedTemplate">
        <h3 class="section-title">参数配置</h3>
        <div class="param-list">
          <div
            v-for="key in Object.keys(parameters)"
            :key="key"
            class="param-item"
          >
            <label class="param-label">{{ paramLabels[key] || key }}</label>
            <el-slider
              v-model="parameters[key]"
              :min="getParamRange(key).min"
              :max="getParamRange(key).max"
              :step="getParamRange(key).step"
              :show-tooltip="true"
              class="param-slider"
            />
            <span class="param-value">{{ parameters[key] }}</span>
          </div>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="section actions" v-if="selectedTemplate">
        <el-button
          type="primary"
          :loading="generating"
          :disabled="!selectedTemplate"
          @click="handleGenerate"
        >
          生成预览
        </el-button>
        <el-button
          :disabled="!previewData"
          @click="openSaveDialog"
        >
          保存为场景草稿
        </el-button>
      </div>

      <!-- 状态提示 -->
      <div class="section" v-if="saveMessage">
        <el-alert
          :type="saveMessageType"
          :closable="true"
          show-icon
          @close="saveMessage = ''"
        >
          {{ saveMessage }}
        </el-alert>
      </div>
    </div>

    <!-- 保存命名对话框 -->
    <el-dialog v-model="saveDialogVisible" title="保存场景草稿" width="400px">
      <el-form :model="saveForm" label-width="80px">
        <el-form-item label="场景名称">
          <el-input v-model="saveForm.name" placeholder="输入场景名称" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="saveDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">确认保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, shallowRef, watch } from 'vue';
import { ElMessage } from 'element-plus';
import * as Cesium from 'cesium';
import CesiumMap from '@/components/map/CesiumMap.vue';
import { useScenarioStore } from '@stores/index';
import type { TemplateInfo, TemplatePreview, MapObject, ScenarioPackage } from '@/types/index';
import { getTemplates, getTemplatePreview, createScenario } from '@api/index';
import {
  createPointEntity,
  createPolygonEntity,
  LAYER_COLORS,
  setEntityVisibility,
} from '@/utils/cesium-helpers';

// ===== 模板图标 + 描述 =====
const templateIcons: Record<string, string> = {
  city: '🏙️',
  cbd: '🏢',
  suburb: '🏘️',
  rural: '🌾',
};

const templateDescriptions: Record<string, string> = {
  city: '高密度城区，高楼、窄路、多客户',
  cbd: '超高层集中商务区，订单密集、禁飞区多',
  suburb: '低密度住宅区，道路稀疏、配送距离长',
  rural: '开阔地域，极少建筑、起降点分散',
};

// ===== 参数中文标签（覆盖后端所有已知参数名） =====
const paramLabels: Record<string, string> = {
  map_range_km: '地图范围 (km)',
  building_density: '建筑密度',
  road_density: '道路密度',
  order_density: '订单密度',
  airspace_density: '空域密度',
  landing_point_count: '起降点数量',
  road_connectivity: '道路连通度',
  warehouse_count: '仓库数量',
  delivery_radius_km: '配送半径 (km)',
  road_sparsity: '道路稀疏度',
  customer_dispersion: '客户分散度',
  endurance_constraint_min: '续航约束 (min)',
  main_corridor_count: '主航路数量',
  no_fly_ratio: '禁飞区比例',
};

// ===== 图层开关 → 地图联动 =====
const scenarioStore = useScenarioStore();

/** layer key → entity id 前缀映射 */
const LAYER_TO_PREFIX: Record<string, string> = {
  warehouses: 'warehouse-',
  customers: 'cust-',
  landing_points: 'landing-',
  no_fly_zones: 'nofly-',
};

// 监听图层显隐变化，同步到地图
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

// ===== 参数范围（根据参数名自动推导） =====
function getParamRange(key: string): { min: number; max: number; step: number } {
  if (key.endsWith('_density') || key.endsWith('_ratio') || key === 'road_connectivity' || key === 'customer_dispersion') {
    return { min: 0.05, max: 1.0, step: 0.05 };
  }
  if (key.endsWith('_count')) {
    return { min: 1, max: 20, step: 1 };
  }
  if (key.endsWith('_km')) {
    return { min: 1, max: 100, step: 1 };
  }
  if (key.endsWith('_min') || key.endsWith('_s')) {
    return { min: 10, max: 120, step: 5 };
  }
  return { min: 1, max: 100, step: 1 };
}

// ===== 工具：解包 API 响应（兼容后端直接返回 / 包装返回两种格式） =====
function unwrapResponse<T>(res: { data: unknown }): T {
  const body = res.data as Record<string, unknown> | null;
  // 如果有 data 字段且有 code，说明是包装格式 {code, message, data}
  if (body && 'data' in body && 'code' in body) {
    return body.data as T;
  }
  // 否则后端直接返回了数据
  return res.data as T;
}

// ===== 状态 =====
const templates = ref<TemplateInfo[]>([]);
const selectedTemplate = ref<TemplateInfo | null>(null);
const parameters = reactive<Record<string, number>>({});
const generating = ref(false);
const previewData = ref<TemplatePreview | null>(null);
const previewStats = ref<Record<string, number> | null>(null);
const saveMessage = ref('');
const saveMessageType = ref<'success' | 'error' | 'warning' | 'info'>('info');
const mapRef = shallowRef<InstanceType<typeof CesiumMap> | null>(null);

// ===== 加载模板列表 =====
async function loadTemplates() {
  try {
    const res = await getTemplates();
    templates.value = unwrapResponse<TemplateInfo[]>(res);
    if (!templates.value || templates.value.length === 0) {
      templates.value = getMockTemplates();
      console.warn('[TemplateGenerate] 后端返回空模板列表，已切换到本地 Mock 数据');
    }
  } catch {
    console.warn('[TemplateGenerate] 模板接口不可用，已切换到本地 Mock 数据');
    templates.value = getMockTemplates();
  }
}

// ===== 选择模板 =====
function selectTemplate(tpl: TemplateInfo) {
  selectedTemplate.value = tpl;
  // 清空旧参数
  for (const key of Object.keys(parameters)) {
    delete parameters[key];
  }
  // 填入选中的模板参数
  if (tpl.parameters) {
    Object.assign(parameters, { ...tpl.parameters });
  }
}

// ===== 生成预览 =====
async function handleGenerate() {
  if (!selectedTemplate.value) return;
  generating.value = true;
  previewData.value = null;
  previewStats.value = null;

  try {
    const res = await getTemplatePreview(selectedTemplate.value.id);
    previewData.value = unwrapResponse<TemplatePreview>(res);
  } catch {
    // 后端不可用 → Mock
    console.warn('[TemplateGenerate] 预览接口不可用，已切换到本地 Mock 预览数据');
    previewData.value = generateMockPreview(selectedTemplate.value.id, parameters);
  }

  previewStats.value = countPreviewObjects(previewData.value!);
  renderPreviewToMap(previewData.value!);
  generating.value = false;
  ElMessage.success('预览已生成');
}

// ===== 保存草稿 =====
const savedScenarioId = ref<string | null>(null);
const savedVersion = ref<number | null>(null);
const saving = ref(false);
const saveDialogVisible = ref(false);
const saveForm = reactive({ name: '' });

function openSaveDialog() {
  if (!selectedTemplate.value) return;
  saveForm.name = `${selectedTemplate.value.name} - ${new Date().toLocaleString('zh-CN')}`;
  saveDialogVisible.value = true;
}

async function handleSave() {
  if (!selectedTemplate.value || !saveForm.name.trim()) return;
  saveMessage.value = '';
  saving.value = true;

  try {
    const res = await createScenario({
      name: saveForm.name.trim(),
      template_id: selectedTemplate.value.id,
      parameters: { ...parameters },
    });
    const scenario = unwrapResponse<ScenarioPackage>(res);
    savedScenarioId.value = scenario.id;
    savedVersion.value = scenario.version ?? null;
    saveMessageType.value = 'success';
    saveDialogVisible.value = false;

    // 同步到 store，让手工编辑页面也能读取
    scenarioStore.setCurrentScenario(scenario);

    saveMessage.value = `已保存！ID: ${scenario.id.slice(0, 8)}... | 版本: v${scenario.version ?? 1} | 状态: ${scenario.status === 'draft' ? '草稿' : scenario.status}`;
  } catch {
    saveMessage.value = '保存失败，请检查后端服务';
    saveMessageType.value = 'error';
  }
  saving.value = false;
}

// ===== 渲染预览到地图 =====
function renderPreviewToMap(data: TemplatePreview) {
  const viewer = mapRef.value?.getViewer();
  if (!viewer) return;

  // 清空
  viewer.entities.removeAll();

  // 渲染点对象：仓库（蓝色）、客户点（绿色）、起降点（金色）
  const pointLayers: { objects: MapObject[]; color: Cesium.Color; prefix: string }[] = [
    { objects: (data.warehouses as MapObject[]) || [], color: LAYER_COLORS.warehouse, prefix: 'warehouse' },
    { objects: (data.customers as MapObject[]) || [], color: LAYER_COLORS.customer, prefix: 'cust' },
    { objects: (data.landing_points as MapObject[]) || [], color: LAYER_COLORS.landing_point, prefix: 'landing' },
  ];

  for (const layer of pointLayers) {
    for (const obj of layer.objects) {
      if (!obj.position) continue;
      createPointEntity(viewer, {
        id: `${layer.prefix}-${obj.id}`,
        position: obj.position,
        color: layer.color,
        label: obj.name || undefined,
      });
    }
  }

  // 渲染面对象：禁飞区（红色）
  const noflyObjects = (data.no_fly_zones as MapObject[]) || [];
  for (const obj of noflyObjects) {
    if (!obj.polygon || obj.polygon.length < 3) continue;
    createPolygonEntity(viewer, {
      id: `nofly-${obj.id}`,
      positions: obj.polygon,
      fillColor: LAYER_COLORS.no_fly_zone,
      outlineColor: LAYER_COLORS.no_fly_zone_outline,
    });
  }
}

// ===== 统计预览对象数 =====
function countPreviewObjects(data: TemplatePreview): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [key, arr] of Object.entries(data)) {
    if (Array.isArray(arr)) {
      counts[key] = arr.length;
    }
  }
  return counts;
}

// ===== Mock 数据（后端不可用时兜底） =====
function getMockTemplates(): TemplateInfo[] {
  return [
    {
      id: 'city',
      name: 'City',
      status: 'ready',
      preview_url: '/api/v1/scenarios/templates/city/preview',
      parameters: { map_range_km: 8, building_density: 0.7, road_density: 0.7, order_density: 0.6, airspace_density: 0.5, landing_point_count: 3 },
    },
    {
      id: 'cbd',
      name: 'CBD',
      status: 'ready',
      preview_url: '/api/v1/scenarios/templates/cbd/preview',
      parameters: { map_range_km: 5, building_density: 0.95, order_density: 0.8, airspace_density: 0.9, main_corridor_count: 3, no_fly_ratio: 0.3, landing_point_count: 2 },
    },
    {
      id: 'suburb',
      name: 'Suburb',
      status: 'ready',
      preview_url: '/api/v1/scenarios/templates/suburb/preview',
      parameters: { map_range_km: 20, building_density: 0.35, road_connectivity: 0.6, warehouse_count: 2, delivery_radius_km: 12, order_density: 0.3, airspace_density: 0.25 },
    },
    {
      id: 'rural',
      name: 'Rural',
      status: 'ready',
      preview_url: '/api/v1/scenarios/templates/rural/preview',
      parameters: { map_range_km: 50, building_density: 0.1, road_sparsity: 0.75, customer_dispersion: 0.85, endurance_constraint_min: 50, order_density: 0.12, airspace_density: 0.15 },
    },
  ];
}

function generateMockPreview(
  _templateId: string,
  _params: Record<string, number>,
): TemplatePreview {
  return {
    id: 'mock-preview',
    name: 'Mock Preview',
    coordinate_system: 'WGS84',
    warehouses: [
      {
        id: 'mock-wh-1',
        name: '中心仓库',
        object_type: 'warehouses',
        position: { lon: 121.47, lat: 31.23, altitude_m: 0 },
        properties: {},
      },
      {
        id: 'mock-wh-2',
        name: '东部仓库',
        object_type: 'warehouses',
        position: { lon: 121.50, lat: 31.23, altitude_m: 0 },
        properties: {},
      },
    ],
    customers: Array.from({ length: 10 }, (_, i) => ({
      id: `mock-cust-${i + 1}`,
      name: `客户点 ${i + 1}`,
      object_type: 'customers',
      position: {
        lon: 121.46 + Math.random() * 0.06,
        lat: 31.21 + Math.random() * 0.04,
        altitude_m: 0,
      },
      properties: {},
    })),
    landing_points: Array.from({ length: 4 }, (_, i) => ({
      id: `mock-landing-${i + 1}`,
      name: `起降点 ${i + 1}`,
      object_type: 'landing_points',
      position: {
        lon: 121.46 + Math.random() * 0.06,
        lat: 31.21 + Math.random() * 0.04,
        altitude_m: 0,
      },
      properties: {},
    })),
    no_fly_zones: [
      {
        id: 'mock-nofly-1',
        name: '禁飞区 A',
        object_type: 'no_fly_zones',
        polygon: [
          { lon: 121.48, lat: 31.24 },
          { lon: 121.50, lat: 31.24 },
          { lon: 121.50, lat: 31.25 },
          { lon: 121.48, lat: 31.25 },
        ],
        properties: {},
      },
    ],
  };
}

// ===== 初始化 =====
loadTemplates();
</script>

<style scoped>
.template-generate {
  display: flex;
  height: 100%;
  overflow: hidden;
}
.left-panel {
  flex: 1;
  position: relative;
  min-width: 0;
}
.right-panel {
  width: 360px;
  flex-shrink: 0;
  overflow-y: auto;
  padding: 16px;
  background: #e8f4fd;
  border-left: 1px solid #d4e8f5;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.preview-stats {
  position: absolute;
  bottom: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1;
  display: flex;
  gap: 12px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  padding: 6px 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}
.stat-item {
  font-size: 12px;
  color: #606266;
  font-family: 'Courier New', monospace;
}
.section {
  margin-bottom: 16px;
}
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid #e4e7ed;
}
.template-cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.template-card {
  padding: 12px;
  background: #ffffff;
  border: 1px solid #d4e8f5;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}
.template-card:hover {
  background: #ecf5ff;
  border-color: #b3d8ff;
}
.template-card.selected {
  background: #ecf5ff;
  border-color: #409EFF;
  box-shadow: 0 0 8px rgba(64, 158, 255, 0.15);
}
.card-icon {
  font-size: 24px;
  margin-bottom: 4px;
}
.card-name {
  font-size: 13px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 2px;
}
.card-desc {
  font-size: 11px;
  color: #909399;
  line-height: 1.4;
}
.param-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.param-item {
  display: flex;
  align-items: center;
  gap: 8px;
}
.param-label {
  width: 90px;
  flex-shrink: 0;
  font-size: 12px;
  color: #606266;
  text-align: right;
}
.param-slider {
  flex: 1;
}
.param-value {
  width: 36px;
  flex-shrink: 0;
  font-size: 12px;
  color: #303133;
  text-align: right;
  font-family: 'Courier New', monospace;
}
.actions {
  display: flex;
  gap: 8px;
}
</style>
