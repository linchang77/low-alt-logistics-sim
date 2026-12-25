<template>
  <div class="osm-import-panel">
    <!-- 顶部：当前地图来源与已入库数量 -->
    <div class="status-bar">
      <el-tag size="small" :type="provider === 'osm' ? 'success' : 'info'" effect="plain">
        {{ provider === 'osm' ? '已导入真实地图' : '合成模板场景' }}
      </el-tag>
      <span class="status-counts">
        道路 {{ counts.roads ?? 0 }} · 建筑 {{ counts.buildings ?? 0 }}
        <template v-if="otherCounts > 0">· 非 OSM 对象 {{ otherCounts }}</template>
      </span>
      <el-button size="small" text :loading="loadingMeta" @click="refreshMetadata">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 1. 范围 -->
    <section class="step">
      <div class="step-title"><span class="step-no">1</span>选择导入范围</div>

      <div class="btn-row">
        <el-button
          size="small"
          :type="drawing ? 'warning' : 'primary'"
          :disabled="!viewer"
          @click="drawing ? cancelDraw() : startDraw()"
        >
          {{ drawing ? '取消框选' : '在地图上框选' }}
        </el-button>
        <el-button size="small" :disabled="!bbox" @click="clearBbox">清除</el-button>
      </div>

      <el-alert v-if="drawing" type="warning" :closable="false" show-icon class="draw-tip">
        按住鼠标左键在地图上拖出矩形。框选期间地图不可拖动/缩放。
      </el-alert>

      <div class="field-row">
        <span class="field-label">经度</span>
        <el-input-number
          v-model="west"
          :precision="6"
          :step="0.001"
          :controls="false"
          size="small"
          class="num-input"
        />
        <span class="field-sep">→</span>
        <el-input-number
          v-model="east"
          :precision="6"
          :step="0.001"
          :controls="false"
          size="small"
          class="num-input"
        />
      </div>
      <div class="field-row">
        <span class="field-label">纬度</span>
        <el-input-number
          v-model="south"
          :precision="6"
          :step="0.001"
          :controls="false"
          size="small"
          class="num-input"
        />
        <span class="field-sep">→</span>
        <el-input-number
          v-model="north"
          :precision="6"
          :step="0.001"
          :controls="false"
          size="small"
          class="num-input"
        />
      </div>

      <!-- 以中心 + 边长快速生成（对齐模板中心的用法） -->
      <div class="span-row">
        <span class="field-label">以中心生成</span>
        <el-input-number
          v-model="spanKm"
          :min="0.2"
          :max="15"
          :step="0.5"
          :precision="1"
          size="small"
          class="num-input"
        />
        <span class="unit">km</span>
        <el-button size="small" :disabled="!center" @click="applyCenterSpan">生成</el-button>
      </div>
      <div class="span-hint">
        范围越大对象越多：上海 1km 见方约几百个对象，3km 见方可达 5000+，地图会明显变卡。
      </div>

      <div class="bbox-summary" :class="{ warn: !!bboxError }">
        <template v-if="bboxError">{{ bboxError }}</template>
        <template v-else-if="bbox">
          {{ bbox.west.toFixed(4) }}, {{ bbox.south.toFixed(4) }} ～
          {{ bbox.east.toFixed(4) }}, {{ bbox.north.toFixed(4) }}
          · 约 {{ approxSizeText }}
        </template>
        <template v-else>尚未选择范围</template>
      </div>
    </section>

    <!-- 2. 内容 -->
    <section class="step">
      <div class="step-title"><span class="step-no">2</span>导入内容</div>

      <el-checkbox v-model="includeRoads">道路</el-checkbox>
      <el-checkbox v-model="includeBuildings">建筑</el-checkbox>

      <div v-if="includeRoads" class="sub-field">
        <div class="sub-label">
          道路等级
          <el-button size="small" text type="primary" @click="resetRoadTypes">重置</el-button>
        </div>
        <el-select
          v-model="roadTypes"
          multiple
          collapse-tags
          collapse-tags-tooltip
          size="small"
          placeholder="选择道路等级"
          class="road-select"
        >
          <el-option
            v-for="type in ROAD_TYPE_OPTIONS"
            :key="type"
            :label="`${OSM_ROAD_TYPE_LABELS[type] || type}（${type}）`"
            :value="type"
          />
        </el-select>
      </div>
    </section>

    <!-- 3. 导入 -->
    <section class="step">
      <div class="step-title"><span class="step-no">3</span>导入</div>

      <el-button
        type="primary"
        :loading="importing"
        :disabled="!canImport"
        class="import-btn"
        @click="doImport"
      >
        {{ importing ? '正在获取 OSM 数据…' : retryMode ? '重试导入' : '导入真实地图' }}
      </el-button>

      <div v-if="importing" class="hint">
        后端正在向 Overpass 拉取数据，最长约 75 秒，请勿关闭页面。
      </div>

      <!-- 替换语义提示 -->
      <el-alert v-if="!importing" type="info" :closable="false" class="tip">
        导入会替换本场景中同类型的 OSM 对象；手工创建的对象会保留。
      </el-alert>

      <!-- 错误 + 重试 -->
      <el-alert v-if="errorText" type="error" :closable="false" show-icon class="result-alert">
        <template #title>导入失败</template>
        <div class="result-body">{{ errorText }}</div>
        <el-button size="small" type="danger" plain @click="doImport">重试</el-button>
      </el-alert>

      <!-- 成功结果 -->
      <el-alert v-else-if="result" type="success" :closable="false" show-icon class="result-alert">
        <template #title>导入完成</template>
        <div class="result-body">
          道路 {{ result.imported.roads ?? 0 }} 条（覆盖 {{ result.replaced.roads ?? 0 }}）<br />
          建筑 {{ result.imported.buildings ?? 0 }} 个（覆盖 {{ result.replaced.buildings ?? 0 }}）<br />
          <span class="muted">
            当前场景累计：道路 {{ result.scenario_object_counts.roads ?? 0 }}、建筑
            {{ result.scenario_object_counts.buildings ?? 0 }}
            <template v-if="result.skipped > 0">，跳过 {{ result.skipped }} 个不支持的元素</template>
          </span>
        </div>
      </el-alert>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import * as Cesium from 'cesium';
import { getMapMetadata, importOsmMap } from '@api/scenarios';
import { createPolygonEntity, removeEntity } from '@/utils/cesium-helpers';
import { unwrapResponse } from '@/utils/api';
import { haversineDistance } from '@/utils/coord';
import {
  DEFAULT_OSM_ROAD_TYPES,
  OSM_ROAD_TYPE_LABELS,
  type GeoCoordinate,
  type MapBbox,
  type MapImportResult,
  type MapImportInclude,
  type MapMetadata,
} from '@/types/index';

/** 后端 validate_bbox 的上限（可被环境变量覆盖，这里按默认值做前置校验） */
const MAX_SPAN_DEGREES = 1;
const MAX_AREA_DEGREES = 0.04;
/** 一纬度约 111.32 km */
const KM_PER_DEGREE = 111.32;

const BBOX_ENTITY_ID = 'osm-bbox-preview';
const ROAD_TYPE_OPTIONS: string[] = [...DEFAULT_OSM_ROAD_TYPES];

const props = defineProps<{
  scenarioId: string | null;
  viewer: Cesium.Viewer | null;
}>();

const emit = defineEmits<{
  imported: [result: MapImportResult];
  /** 开始/结束在地图上框选——父组件据此清掉「放置对象」工具，避免顺手放出一个对象 */
  'draw-change': [drawing: boolean];
}>();

// ===== 状态 =====

const west = ref(121.47);
const south = ref(31.23);
const east = ref(121.475);
const north = ref(31.235);
/** 未填写/未框选范围时置 false，此时提交按钮禁用 */
const hasBbox = ref(false);

/**
 * 默认 1km 见方。
 * 实测上海人民广场 3km 见方会拉回 1593 条道路 + 3873 个建筑，贴地多边形太多会把
 * 浏览器拖慢，所以默认给小一点，需要更大范围时由用户自己调。
 */
const spanKm = ref(1);
const includeRoads = ref(true);
const includeBuildings = ref(true);
const roadTypes = ref<string[]>([...DEFAULT_OSM_ROAD_TYPES]);

const importing = ref(false);
const loadingMeta = ref(false);
const drawing = ref(false);
const result = ref<MapImportResult | null>(null);
const errorText = ref('');
/** 上次失败后按钮文案变为「重试导入」 */
const retryMode = ref(false);

const provider = ref('template');
const center = ref<GeoCoordinate | null>(null);
/** source=openstreetmap 的对象数 */
const counts = ref<{ roads?: number; buildings?: number }>({});
/** 该类型对象总数（含模板生成与手工创建的） */
const scenarioCounts = ref<{ roads?: number; buildings?: number }>({});

// ===== 派生 =====

const bbox = computed<MapBbox | null>(() =>
  hasBbox.value ? { west: west.value, south: south.value, east: east.value, north: north.value } : null,
);

/** 非 OSM 来源的对象数（模板合成的 + 手工创建的）= 总数 - 其中来自 OSM 的数量 */
const otherCounts = computed(
  () =>
    Math.max(0, (scenarioCounts.value.roads ?? 0) - (counts.value.roads ?? 0)) +
    Math.max(0, (scenarioCounts.value.buildings ?? 0) - (counts.value.buildings ?? 0)),
);

/** 与后端 validate_bbox 一致的前置校验，避免白等一次请求 */
const bboxError = computed<string>(() => {
  if (!hasBbox.value) return '';
  // el-input-number 被清空时值会变成 null，先做数值校验再比较大小
  const w = Number(west.value);
  const s = Number(south.value);
  const e = Number(east.value);
  const n = Number(north.value);
  if (![w, s, e, n].every((v) => Number.isFinite(v))) {
    return '范围不完整：请把四个边界值都填上。';
  }
  if (!(-180 <= w && w < e && e <= 180 && -90 <= s && s < n && n <= 90)) {
    return '范围不合法：需满足 西<东、南<北，且经纬度在有效区间内。';
  }
  if (e - w > MAX_SPAN_DEGREES || n - s > MAX_SPAN_DEGREES) {
    return `范围过大：每条边不能超过 ${MAX_SPAN_DEGREES} 度。`;
  }
  if ((e - w) * (n - s) > MAX_AREA_DEGREES) {
    return `范围面积过大：最大 ${MAX_AREA_DEGREES} 平方度（上海约 19km × 22km）。`;
  }
  return '';
});

/** 框选范围的近似尺寸，给用户一个直观感受 */
const approxSizeText = computed(() => {
  const b = bbox.value;
  if (!b || bboxError.value) return '';
  const widthKm =
    haversineDistance({ lon: b.west, lat: b.south }, { lon: b.east, lat: b.south }) / 1000;
  const heightKm = (b.north - b.south) * KM_PER_DEGREE;
  return `${widthKm.toFixed(1)} × ${heightKm.toFixed(1)} km`;
});

const canImport = computed(
  () =>
    !!props.scenarioId &&
    !!bbox.value &&
    !bboxError.value &&
    !importing.value &&
    (includeRoads.value || includeBuildings.value) &&
    (!includeRoads.value || roadTypes.value.length > 0),
);

watch([includeRoads], () => {
  // 两种内容都不选时无从导入，至少保留一种
  if (!includeRoads.value && !includeBuildings.value) includeBuildings.value = true;
});
watch([includeBuildings], () => {
  if (!includeRoads.value && !includeBuildings.value) includeRoads.value = true;
});

// ===== 元数据 =====

watch(
  () => props.scenarioId,
  (id) => {
    result.value = null;
    errorText.value = '';
    retryMode.value = false;
    hasBbox.value = false;
    clearBboxPreview();
    if (id) void refreshMetadata();
  },
  { immediate: true },
);

async function refreshMetadata(): Promise<void> {
  const id = props.scenarioId;
  if (!id) return;
  loadingMeta.value = true;
  try {
    const res = await getMapMetadata(id);
    const meta = unwrapResponse<MapMetadata>(res.data);
    provider.value = meta.provider ?? 'template';
    center.value = meta.center ?? null;
    counts.value = meta.object_counts ?? {};
    scenarioCounts.value = meta.scenario_object_counts ?? {};
    if (meta.bbox) {
      // 已导入过的场景：回填并直接选中原范围，重导只需点一下按钮
      // （Overpass 间歇性 502，重导很常见）。未导入过的场景只预填输入框，
      // 那个 bbox 是从模板对象推出来的，不该替用户做主。
      fillBbox(meta.bbox, meta.provider === 'osm');
    }
  } catch (e) {
    console.warn('[OsmImportPanel] 获取地图元数据失败:', e);
  } finally {
    loadingMeta.value = false;
  }
}

// ===== 范围设定 =====

function fillBbox(b: MapBbox, markSelected = true): void {
  west.value = b.west;
  south.value = b.south;
  east.value = b.east;
  north.value = b.north;
  if (markSelected) hasBbox.value = true;
  scheduleBboxRender();
}

function clearBbox(): void {
  hasBbox.value = false;
  clearBboxPreview();
}

/** 以场景中心 + 边长（km）生成正方形范围 */
function applyCenterSpan(): void {
  const c = center.value;
  if (!c) {
    ElMessage.warning('未取到场景中心坐标，请手动框选或填写。');
    return;
  }
  const halfLat = spanKm.value / 2 / KM_PER_DEGREE;
  // 经度方向随纬度收缩，按中心纬度取近似即可
  const halfLon = spanKm.value / 2 / (KM_PER_DEGREE * Math.max(0.1, Math.cos((c.lat * Math.PI) / 180)));
  fillBbox({
    west: round6(c.lon - halfLon),
    east: round6(c.lon + halfLon),
    south: round6(c.lat - halfLat),
    north: round6(c.lat + halfLat),
  });
}

function round6(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

function resetRoadTypes(): void {
  roadTypes.value = [...DEFAULT_OSM_ROAD_TYPES];
}

// ===== 地图框选 =====

let handler: Cesium.ScreenSpaceEventHandler | null = null;
let dragStart: { lon: number; lat: number } | null = null;
let rafId = 0;

function startDraw(): void {
  const viewer = props.viewer;
  if (!viewer) {
    ElMessage.warning('地图尚未就绪');
    return;
  }
  cancelDraw();

  // 关掉相机交互，否则拖框的同时地图会跟着旋转
  viewer.scene.screenSpaceCameraController.enableInputs = false;

  handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
    dragStart = pickLonLat(event.position);
  }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

  handler.setInputAction((event: { endPosition: Cesium.Cartesian2 }) => {
    if (!dragStart) return;
    const cur = pickLonLat(event.endPosition);
    if (cur) fillBbox(bboxFromCorners(dragStart, cur));
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

  handler.setInputAction((event: { position: Cesium.Cartesian2 }) => {
    const start = dragStart;
    dragStart = null;
    if (!start) return;
    const end = pickLonLat(event.position);
    if (!end) return;
    const dragged = bboxFromCorners(start, end);
    // 拖得太小视为误点，不覆盖原有范围
    if (dragged.east - dragged.west < 1e-5 || dragged.north - dragged.south < 1e-5) {
      ElMessage.warning('框选范围太小了，请按住左键拖出一个更大的矩形。');
      return;
    }
    fillBbox(dragged);
    stopDraw();
  }, Cesium.ScreenSpaceEventType.LEFT_UP);

  drawing.value = true;
  emit('draw-change', true);
}

function cancelDraw(): void {
  stopDraw();
}

function stopDraw(): void {
  handler?.destroy();
  handler = null;
  dragStart = null;
  // 恢复相机交互（取局部变量而非直接改 props.viewer，后者会触发 no-mutating-props）
  const viewer = props.viewer;
  if (viewer) {
    viewer.scene.screenSpaceCameraController.enableInputs = true;
  }
  if (drawing.value) {
    drawing.value = false;
    emit('draw-change', false);
  }
}

function pickLonLat(pos: Cesium.Cartesian2): { lon: number; lat: number } | null {
  const viewer = props.viewer;
  if (!viewer) return null;
  // 用椭球体拾取而非 pickPosition：地形/实体高度会影响结果，框选只需要经纬度
  const cartesian = viewer.camera.pickEllipsoid(pos, viewer.scene.globe.ellipsoid);
  if (!cartesian) return null;
  const carto = Cesium.Cartographic.fromCartesian(cartesian);
  if (!carto) return null;
  return { lon: Cesium.Math.toDegrees(carto.longitude), lat: Cesium.Math.toDegrees(carto.latitude) };
}

function bboxFromCorners(
  a: { lon: number; lat: number },
  b: { lon: number; lat: number },
): MapBbox {
  return {
    west: Math.min(a.lon, b.lon),
    east: Math.max(a.lon, b.lon),
    south: Math.min(a.lat, b.lat),
    north: Math.max(a.lat, b.lat),
  };
}

// ===== 范围预览矩形 =====

function bboxCorners(b: MapBbox): GeoCoordinate[] {
  return [
    { lon: b.west, lat: b.south },
    { lon: b.east, lat: b.south },
    { lon: b.east, lat: b.north },
    { lon: b.west, lat: b.north },
  ];
}

function clearBboxPreview(): void {
  if (props.viewer) removeEntity(props.viewer, BBOX_ENTITY_ID);
}

/** 合并同一帧内的多次刷新，拖拽时每帧最多重建一次 Entity */
function scheduleBboxRender(): void {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    renderBboxPreview();
  });
}

function renderBboxPreview(): void {
  const viewer = props.viewer;
  if (!viewer) return;
  removeEntity(viewer, BBOX_ENTITY_ID);
  const b = bbox.value;
  if (!b) return;
  createPolygonEntity(viewer, {
    id: BBOX_ENTITY_ID,
    positions: bboxCorners(b),
    fillColor: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.15),
    outlineColor: Cesium.Color.fromCssColorString('#0ea5e9'),
    outlineWidth: 2,
    clampToGround: true,
  });
}

onBeforeUnmount(() => {
  stopDraw();
  if (rafId) cancelAnimationFrame(rafId);
  clearBboxPreview();
});

// ===== 导入 =====

async function doImport(): Promise<void> {
  const id = props.scenarioId;
  const b = bbox.value;
  if (!id) {
    ElMessage.warning('请先选择场景');
    return;
  }
  if (!b || bboxError.value) {
    ElMessage.warning(bboxError.value || '请先选择导入范围');
    return;
  }

  const include: MapImportInclude[] = [];
  if (includeRoads.value) include.push('roads');
  if (includeBuildings.value) include.push('buildings');
  if (include.length === 0) {
    ElMessage.warning('请至少选择道路或建筑之一');
    return;
  }
  if (includeRoads.value && roadTypes.value.length === 0) {
    ElMessage.warning('请至少选择一种道路等级');
    return;
  }

  importing.value = true;
  errorText.value = '';
  retryMode.value = false;
  try {
    const res = await importOsmMap(id, {
      bbox: b,
      include,
      road_types: includeRoads.value ? roadTypes.value : [...DEFAULT_OSM_ROAD_TYPES],
    });
    const data = unwrapResponse<MapImportResult>(res.data);
    result.value = data;
    provider.value = data.provider ?? 'osm';
    counts.value = data.object_counts ?? counts.value;
    scenarioCounts.value = data.scenario_object_counts ?? scenarioCounts.value;
    ElMessage.success(
      `导入完成：道路 ${data.imported.roads ?? 0} 条、建筑 ${data.imported.buildings ?? 0} 个`,
    );
    emit('imported', data);
  } catch (e) {
    errorText.value = describeError(e);
    retryMode.value = true;
  } finally {
    importing.value = false;
  }
}

/**
 * 把 axios 错误转成能指导下一步操作的中文说明。
 * 后端 502 的 body 是 { detail: { code: 'MAP_SOURCE_UNAVAILABLE', message: '...' } }。
 */
function describeError(err: unknown): string {
  const e = err as {
    code?: string;
    message?: string;
    response?: { status?: number; data?: { detail?: unknown; message?: string } };
  };
  if (e?.code === 'ECONNABORTED') {
    return '请求超时（超过 120 秒）。Overpass 服务可能正忙，直接点重试即可。';
  }
  const detail = e?.response?.data?.detail;
  if (detail && typeof detail === 'object') {
    const d = detail as { code?: string; message?: string };
    if (d.code === 'MAP_SOURCE_UNAVAILABLE') {
      return `OSM 数据源暂时不可用：${d.message ?? 'Overpass 返回错误'}。这是公共服务的间歇性故障，重试通常就能成功。`;
    }
    if (d.message) return d.message;
  }
  if (typeof detail === 'string') return detail;
  if (e?.response?.status === 502) {
    return '网关错误：后端访问 Overpass 失败。重试通常就能成功。';
  }
  if (e?.response?.status === 404) {
    return '场景不存在，可能已被删除，请刷新列表。';
  }
  return e?.response?.data?.message || e?.message || '导入失败，请重试。';
}

/** 供父组件在一次场景重载后重新画回范围矩形 */
defineExpose({ redrawBboxPreview: renderBboxPreview });
</script>

<style scoped>
.osm-import-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.status-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.status-counts {
  flex: 1;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.step {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.step-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.step-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 11px;
}

.btn-row,
.span-row,
.field-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.field-label {
  flex: none;
  width: 62px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.field-sep,
.unit {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.num-input {
  width: 120px;
}

.span-row .num-input {
  width: 90px;
}

.bbox-summary {
  padding: 6px 8px;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
  word-break: break-all;
}

.bbox-summary.warn {
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}

.sub-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sub-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.road-select {
  width: 100%;
}

.import-btn {
  width: 100%;
}

.hint,
.span-hint {
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.span-hint {
  color: var(--el-text-color-placeholder);
}

.tip {
  padding: 6px 10px;
}

.result-alert {
  align-items: flex-start;
}

.result-body {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.7;
  word-break: break-all;
}

.result-body .muted {
  color: var(--el-text-color-secondary);
}
</style>
