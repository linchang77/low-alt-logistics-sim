<template>
  <div class="template-generate">
    <!-- 左侧：地图预览 -->
    <div class="left-panel">
      <CesiumMap
        ref="mapRef"
        :lon="centerLon"
        :lat="centerLat"
        :altitude_m="initialViewAltitude"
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

      <!-- 中心坐标 -->
      <div class="section">
        <h3 class="section-title">中心坐标（WGS84）</h3>
        <div class="center-presets">
          <el-button
            v-for="preset in CENTER_PRESETS"
            :key="preset.label"
            size="small"
            :type="isPresetActive(preset) ? 'primary' : 'default'"
            @click="applyPreset(preset)"
          >
            {{ preset.label }}
          </el-button>
        </div>
        <div class="center-inputs">
          <label class="center-label">经度</label>
          <el-input-number
            v-model="centerLon"
            :precision="6"
            :step="0.001"
            :min="-180"
            :max="180"
            size="small"
            controls-position="right"
            class="center-input"
          />
          <label class="center-label">纬度</label>
          <el-input-number
            v-model="centerLat"
            :precision="6"
            :step="0.001"
            :min="-90"
            :max="90"
            size="small"
            controls-position="right"
            class="center-input"
          />
        </div>
        <div class="center-hint">
          预览与保存都会以该中心生成模板对象（center_lon / center_lat），两者必须成对填写。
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
import { ref, reactive, computed, shallowRef, watch } from 'vue';
import { ElMessage } from 'element-plus';
import * as Cesium from 'cesium';
import CesiumMap from '@/components/map/CesiumMap.vue';
import { useScenarioStore } from '@stores/index';
import type {
  TemplateInfo,
  TemplatePreview,
  MapObject,
  ScenarioPackage,
  GeoCoordinate,
} from '@/types/index';
import { getTemplates, getTemplatePreview, createScenario } from '@api/index';
import { DEFAULT_CENTER, haversineDistance } from '@/utils/coord';
import {
  altitudeForSpanKm,
  createPointEntity,
  createPolygonEntity,
  DEFAULT_SPAN_KM,
  LAYER_COLORS,
  setEntityVisibility,
} from '@/utils/cesium-helpers';

// ===== 中心坐标 =====
/**
 * 常用中心预设（WGS84）。
 * 只保留上海：北京为禁飞区，模板的合成对象不应再落在北京。
 */
const CENTER_PRESETS = [
  { label: '上海人民广场', lon: DEFAULT_CENTER.lon, lat: DEFAULT_CENTER.lat },
];
/**
 * 预览锚点与请求中心偏差超过该距离(km)时，判定后端没采纳 center 参数，
 * 此时跳过本地缩放（宁可直接露出北京的数据，也不要把它缩放到一个莫名其妙的位置）。
 */
const CENTER_MISMATCH_KM = 50;

const centerLon = ref(CENTER_PRESETS[0].lon);
const centerLat = ref(CENTER_PRESETS[0].lat);

function isPresetActive(preset: { lon: number; lat: number }): boolean {
  return (
    Math.abs(centerLon.value - preset.lon) < 1e-6 && Math.abs(centerLat.value - preset.lat) < 1e-6
  );
}

function applyPreset(preset: { lon: number; lat: number }): void {
  centerLon.value = preset.lon;
  centerLat.value = preset.lat;
  flyToCenter();
}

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

  const center = readCenter();
  if (!center) {
    ElMessage.warning('中心经纬度不完整，请填写后再生成预览');
    return;
  }

  generating.value = true;
  previewData.value = null;
  previewStats.value = null;
  saveMessage.value = '';

  try {
    const res = await getTemplatePreview(selectedTemplate.value.id, {
      building_density: parameters.building_density,
      order_density: parameters.order_density,
      airspace_density: parameters.airspace_density,
      center_lon: center.lon,
      center_lat: center.lat,
    });
    const raw = unwrapResponse<TemplatePreview>(res);
    // 中心已由后端处理，这里只补「地图范围」——预览接口收不到这个参数
    const scaled = scalePreviewToFormRange(raw);
    previewData.value = scaled ?? raw;
    if (scaled) {
      saveMessageType.value = 'info';
      saveMessage.value =
        `预览接口只接受三个密度参数，模板对象是按模板默认地图范围算的，` +
        `前端已按当前设置 ${parameters.map_range_km} km 等比缩放。保存后的对象位置与此一致。`;
    }
  } catch {
    // 后端不可用 → Mock（Mock 已经按所选中心散布，不要再缩放）
    console.warn('[TemplateGenerate] 预览接口不可用，已切换到本地 Mock 预览数据');
    previewData.value = generateMockPreview(
      selectedTemplate.value.id,
      parameters,
      center.lon,
      center.lat,
    );
  }

  previewStats.value = countPreviewObjects(previewData.value!);
  renderPreviewToMap(previewData.value!);
  flyToCenter();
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

  const center = readCenter();
  if (!center) {
    saveMessageType.value = 'error';
    saveMessage.value = '中心经纬度不完整，请填写后再保存。';
    return;
  }

  saveMessage.value = '';
  saving.value = true;

  try {
    const res = await createScenario({
      name: saveForm.name.trim(),
      template_id: selectedTemplate.value.id,
      // center_lon / center_lat 是后端 template_objects 读取的模板中心。
      // 两个必须成对传：只传一个的话另一个会退回模板内置中心（北京），
      // 得到「上海经度 + 北京纬度」这种位置。
      parameters: {
        ...parameters,
        center_lon: center.lon,
        center_lat: center.lat,
      },
    });
    const scenario = unwrapResponse<ScenarioPackage>(res);
    savedScenarioId.value = scenario.id;
    savedVersion.value = scenario.version ?? null;
    saveMessageType.value = 'success';
    saveDialogVisible.value = false;

    // 同步到 store，让手工编辑页面也能读取
    scenarioStore.setCurrentScenario(scenario);

    saveMessage.value =
      `已保存！ID: ${scenario.id.slice(0, 8)}... | 版本: v${scenario.version ?? 1} | 状态: ${scenario.status === 'draft' ? '草稿' : scenario.status}` +
      ` | 中心: ${center.lon.toFixed(4)}, ${center.lat.toFixed(4)}`;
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

// ===== 相机定位 =====
/** 按地图范围估算观察高度（米），与地图编辑页共用同一套系数 */
function viewAltitude(): number {
  return altitudeForSpanKm(Number(parameters.map_range_km ?? DEFAULT_SPAN_KM));
}

/** 地图首次挂载时使用的观察高度 */
const initialViewAltitude = computed(() => viewAltitude());

/** 飞到当前设定的中心坐标 */
function flyToCenter(): void {
  mapRef.value?.flyTo(centerLon.value, centerLat.value, viewAltitude());
}

// ===== 预览数据的中心与缩放校正 =====

/**
 * 读取中心坐标，无效时返回 null。
 *
 * el-input-number 被清空后值会变成 null（TS 上标的是 number，运行时不是）。
 * 这时如果把 null 提交上去，后端的 `float | None` 会当成「没传」处理，
 * 而经度、纬度是各自独立兜底的——只传一半会得到「上海经度 + 北京纬度」这种
 * 无意义的位置，所以这里统一挡掉。
 */
function readCenter(): GeoCoordinate | null {
  const lon = centerLon.value as number | null;
  const lat = centerLat.value as number | null;
  if (lon == null || lat == null) return null;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return { lon, lat };
}

/**
 * 预览数据的基准中心（后端返回的第一个仓库）。
 *
 * 后端 template_objects() 里第一个仓库就落在请求的中心上，所以正常情况下它就是
 * centerLon/centerLat。留这个函数是为了下面的校验。
 */
function previewAnchor(data: TemplatePreview): GeoCoordinate | null {
  return data.warehouses?.[0]?.position ?? null;
}

/** 缩放系数：当前地图范围 / 模板默认地图范围 */
function previewScale(tpl: TemplateInfo | null): number {
  const defaultRange = Number(tpl?.parameters?.map_range_km);
  const currentRange = Number(parameters.map_range_km);
  if (!Number.isFinite(defaultRange) || defaultRange <= 0) return 1;
  if (!Number.isFinite(currentRange) || currentRange <= 0) return 1;
  return currentRange / defaultRange;
}

/**
 * 按「地图范围」把预览缩放成保存后的疏密。返回 null 表示本次不需要改动。
 *
 * 后端 preview 接口只接受 building_density / order_density / airspace_density 三个参数
 * （center_lon/center_lat 已支持），`map_range_km` 拿的仍是模板默认值；
 * 而保存走的是表单里的值。传了 center 时 spatial_scale 与 range_scale 都等于
 * map_range_km/8，所以保存结果 == 预览以中心为原点缩放 k = 当前范围/模板默认范围 倍。
 * k 为 1（范围保持模板默认值）时原样返回。
 *
 * 其余参数（road_density / landing_point_count / customer_dispersion / no_fly_ratio 等）
 * 预览接口同样收不到，这里补不了，改这些参数时预览与保存仍会有出入。
 *
 * 只在数据确实落在目标中心附近时才缩放：万一后端哪天不再接受 center，这里会原样返回
 * 北京的数据（一眼能看出来），而不是把它缩放到一个莫名其妙的位置。
 */
function scalePreviewToFormRange(data: TemplatePreview): TemplatePreview | null {
  const k = previewScale(selectedTemplate.value);
  if (Math.abs(k - 1) < 1e-9) return null;

  const anchor = previewAnchor(data);
  const center = readCenter();
  if (!anchor || !center) return null;

  const offsetKm = haversineDistance(anchor, center) / 1000;
  if (offsetKm > CENTER_MISMATCH_KM) return null;

  const toScaled = (point: GeoCoordinate): GeoCoordinate => ({
    lon: center.lon + (point.lon - center.lon) * k,
    lat: center.lat + (point.lat - center.lat) * k,
    altitude_m: point.altitude_m ?? undefined,
  });

  const scaled: TemplatePreview = { ...data };
  for (const [key, value] of Object.entries(data)) {
    if (!Array.isArray(value)) continue;
    scaled[key] = (value as MapObject[]).map((obj) => ({
      ...obj,
      position: obj.position ? toScaled(obj.position) : undefined,
      polygon: obj.polygon?.map(toScaled),
    }));
  }
  return scaled;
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
  centerLonValue: number,
  centerLatValue: number,
): TemplatePreview {
  // 以选定中心为基准散布对象，使 Mock 预览与真实保存位置保持一致
  const spread = 0.02;
  const around = () => ({
    lon: centerLonValue + (Math.random() - 0.5) * spread,
    lat: centerLatValue + (Math.random() - 0.5) * spread,
    altitude_m: 0,
  });
  return {
    id: 'mock-preview',
    name: 'Mock Preview',
    coordinate_system: 'WGS84',
    warehouses: [
      {
        id: 'mock-wh-1',
        name: '中心仓库',
        object_type: 'warehouses',
        position: { lon: centerLonValue, lat: centerLatValue, altitude_m: 0 },
        properties: {},
      },
      {
        id: 'mock-wh-2',
        name: '东部仓库',
        object_type: 'warehouses',
        position: { lon: centerLonValue + 0.03, lat: centerLatValue, altitude_m: 0 },
        properties: {},
      },
    ],
    customers: Array.from({ length: 10 }, (_, i) => ({
      id: `mock-cust-${i + 1}`,
      name: `客户点 ${i + 1}`,
      object_type: 'customers',
      position: around(),
      properties: {},
    })),
    landing_points: Array.from({ length: 4 }, (_, i) => ({
      id: `mock-landing-${i + 1}`,
      name: `起降点 ${i + 1}`,
      object_type: 'landing_points',
      position: around(),
      properties: {},
    })),
    no_fly_zones: [
      {
        id: 'mock-nofly-1',
        name: '禁飞区 A',
        object_type: 'no_fly_zones',
        polygon: [
          { lon: centerLonValue + 0.01, lat: centerLatValue + 0.01 },
          { lon: centerLonValue + 0.03, lat: centerLatValue + 0.01 },
          { lon: centerLonValue + 0.03, lat: centerLatValue + 0.03 },
          { lon: centerLonValue + 0.01, lat: centerLatValue + 0.03 },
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
.center-presets {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}
.center-inputs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.center-label {
  font-size: 12px;
  color: #606266;
}
.center-input {
  width: 130px;
}
.center-hint {
  margin-top: 8px;
  font-size: 11px;
  color: #909399;
  line-height: 1.5;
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
