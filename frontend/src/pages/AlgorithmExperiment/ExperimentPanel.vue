<template>
  <div class="exp">
    <div class="exp__main">
      <!-- 左侧：目录 + 参数 + 场景配置 -->
      <div class="exp__left">
        <el-card shadow="never" class="exp__card">
          <template #header>
            <span class="exp__card-title">算法目录</span>
            <el-button text type="primary" size="small" :loading="loadingCatalog" @click="loadCatalog">
              刷新
            </el-button>
          </template>

          <el-collapse v-model="openGroups" v-loading="loadingCatalog">
            <el-collapse-item
              v-for="g in groupedCatalog"
              :key="g.category"
              :name="g.category"
            >
              <template #title>
                <el-tag :type="categoryTag(g.category)" size="small" effect="plain">
                  {{ g.label }}
                </el-tag>
                <span class="exp__group-count">{{ g.items.length }}</span>
              </template>

              <div
                v-for="def in g.items"
                :key="`${def.name}@${def.version}`"
                class="exp__algo"
                :class="{ 'exp__algo--active': isSelected(def) }"
                @click="selectAlgorithm(def)"
              >
                <div class="exp__algo-name">{{ def.title || def.name }}</div>
                <div class="exp__algo-meta">{{ def.name }} · v{{ def.version }}</div>
              </div>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <el-card v-if="selected" shadow="never" class="exp__card">
          <template #header>
            <span class="exp__card-title">参数配置</span>
            <el-tag size="small" type="info">{{ selected.category }}/{{ selected.name }}</el-tag>
          </template>

          <p class="exp__desc">{{ selected.description }}</p>

          <!-- 路径算法：起终点 -->
          <el-form v-if="showPathInput" label-width="120px" size="small" class="exp__path-form">
            <el-form-item label="起点经度">
              <el-input-number v-model="startCoord.lon" :precision="6" :step="0.001" style="width: 100%" />
            </el-form-item>
            <el-form-item label="起点纬度">
              <el-input-number v-model="startCoord.lat" :precision="6" :step="0.001" style="width: 100%" />
            </el-form-item>
            <el-form-item label="终点经度">
              <el-input-number v-model="destCoord.lon" :precision="6" :step="0.001" style="width: 100%" />
            </el-form-item>
            <el-form-item label="终点纬度">
              <el-input-number v-model="destCoord.lat" :precision="6" :step="0.001" style="width: 100%" />
            </el-form-item>
          </el-form>

          <JsonSchemaForm
            :key="selectedKey"
            :schema="currentSchema"
            :model-value="params"
            @update:model-value="params = $event"
          />

          <div class="exp__actions">
            <el-button type="primary" :loading="invoking" @click="runInvoke">调用预览</el-button>
            <el-button :disabled="!scenarioId" @click="addConfig">加入场景配置</el-button>
          </div>
        </el-card>

        <el-card shadow="never" class="exp__card">
          <template #header>
            <span class="exp__card-title">场景算法配置</span>
            <el-button text type="primary" size="small" :loading="loadingConfigs" @click="loadConfigs">
              刷新
            </el-button>
          </template>

          <el-empty v-if="configs.length === 0 && !loadingConfigs" description="暂无配置" :image-size="48" />
          <el-table v-else :data="configs" size="small" max-height="260">
            <el-table-column label="算法" min-width="120">
              <template #default="{ row }">
                {{ row.title || row.name }}
              </template>
            </el-table-column>
            <el-table-column label="类别" width="110">
              <template #default="{ row }">
                <el-tag size="small" :type="categoryTag(row.category)" effect="plain">
                  {{ categoryLabel(row.category) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="启用" width="70">
              <template #default="{ row }">
                <el-switch :model-value="row.enabled" @change="toggleConfig(row, $event)" />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="applyConfig(row)">加载</el-button>
                <el-button link type="danger" size="small" @click="removeConfig(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </div>

      <!-- 右侧：调用结果 -->
      <div class="exp__right">
        <el-card shadow="never" class="exp__card">
          <template #header><span class="exp__card-title">调用结果</span></template>

          <el-empty v-if="!result && !invoking" description="选择算法并点击「调用预览」查看结果" :image-size="48" />

          <div v-else-if="result" class="exp__result">
            <div class="exp__result-head">
              <el-tag :type="result.status === 'succeeded' ? 'success' : 'danger'">
                {{ result.status }}
              </el-tag>
              <span class="exp__result-duration">耗时 {{ result.duration_ms }} ms</span>
            </div>

            <!-- 路径类结果 -->
            <el-descriptions v-if="pathInfo" :column="2" size="small" border class="exp__desc-block">
              <el-descriptions-item label="距离">{{ pathInfo.distanceText }}</el-descriptions-item>
              <el-descriptions-item label="规划器">{{ pathInfo.planner }}</el-descriptions-item>
              <el-descriptions-item v-if="result.category === 'ugv_path'" label="接驳距离">
                {{ pathInfo.accessText }}
              </el-descriptions-item>
              <el-descriptions-item label="路线/航点">
                {{ pathInfo.routeCount }} 条 / {{ pathInfo.pointCount }} 点
              </el-descriptions-item>
            </el-descriptions>

            <!-- 任务分配结果 -->
            <template v-else-if="assignmentRows.length">
              <div class="exp__result-sub">分配结果（{{ assignmentRows.length }} 单）</div>
              <el-table :data="assignmentRows" size="small" max-height="220">
                <el-table-column prop="order_id" label="订单" min-width="120" />
                <el-table-column prop="vehicle_id" label="运力" min-width="120" />
                <el-table-column prop="score_seconds" label="评分(秒)" width="110" />
              </el-table>
            </template>

            <!-- 安全检测结果 -->
            <template v-else-if="safetyInfo">
              <div class="exp__result-sub">
                <el-tag :type="safetyInfo.safe ? 'success' : 'danger'">
                  {{ safetyInfo.safe ? '安全' : `发现 ${safetyInfo.violations.length} 处冲突` }}
                </el-tag>
              </div>
              <el-table v-if="safetyInfo.violations.length" :data="safetyInfo.violations" size="small" max-height="220">
                <el-table-column prop="code" label="冲突码" width="110" />
                <el-table-column prop="message" label="描述" min-width="160" />
                <el-table-column prop="vehicle_id" label="运力" width="120" />
                <el-table-column prop="object_id" label="对象" width="120" />
              </el-table>
            </template>

            <!-- 协同结果 -->
            <el-descriptions v-else-if="coordInfo" :column="2" size="small" border class="exp__desc-block">
              <el-descriptions-item label="模式">{{ coordInfo.mode ?? '—' }}</el-descriptions-item>
              <el-descriptions-item label="ETA">{{ coordInfo.eta_seconds ?? '—' }} s</el-descriptions-item>
              <el-descriptions-item label="等待">{{ coordInfo.waiting_seconds ?? '—' }} s</el-descriptions-item>
              <el-descriptions-item label="交接点">{{ coordInfo.handoff_point_id ?? '—' }}</el-descriptions-item>
            </el-descriptions>

            <el-collapse class="exp__raw">
              <el-collapse-item title="原始输出 (JSON)">
                <pre class="exp__raw-pre">{{ JSON.stringify(result.output, null, 2) }}</pre>
              </el-collapse-item>
            </el-collapse>
          </div>
        </el-card>
      </div>
    </div>

    <!-- 路线预览：单独一行，占满宽度 -->
    <div class="exp__preview">
      <el-card shadow="never" class="exp__card">
        <template #header>
          <span class="exp__card-title">路线预览</span>
          <el-button link type="primary" size="small" @click="clearMap">清除</el-button>
        </template>
        <div class="exp__map">
          <CesiumMap @ready="onMapReady" />
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue';
import * as Cesium from 'cesium';
import { ElMessage, ElMessageBox } from 'element-plus';
import { getAlgorithms, invokeAlgorithm, getAlgorithmConfigs, createAlgorithmConfig, updateAlgorithmConfig, deleteAlgorithmConfig } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatDistance } from '@/utils/format';
import { clearPreview, drawRoutes, type PreviewRoute } from '@/utils/algorithm-preview';
import {
  categoryLabel,
  categoryTag,
  isPathCategory,
  slotOf,
  buildPathInput,
  DEFAULT_PATH_ENDPOINTS,
} from '@/utils/algorithm-labels';
import JsonSchemaForm from '@/components/common/JsonSchemaForm.vue';
import CesiumMap from '@/components/map/CesiumMap.vue';
import type {
  AlgorithmDefinition,
  AlgorithmConfig,
  AlgorithmInvocationRequest,
  AlgorithmInvocationResult,
  GeoCoordinate,
} from '@/types/index';
import { EMPTY_PARAMETER_SCHEMA } from '@/types/index';

const props = defineProps<{ scenarioId: string }>();

const catalog = ref<AlgorithmDefinition[]>([]);
const configs = ref<AlgorithmConfig[]>([]);
const loadingCatalog = ref(false);
const loadingConfigs = ref(false);

const selected = ref<AlgorithmDefinition | null>(null);
const params = ref<Record<string, unknown>>({});
const invoking = ref(false);
const result = ref<AlgorithmInvocationResult | null>(null);

const viewer = ref<Cesium.Viewer | null>(null);
const openGroups = ref<string[]>([]);

const startCoord = reactive({ ...DEFAULT_PATH_ENDPOINTS.start });
const destCoord = reactive({ ...DEFAULT_PATH_ENDPOINTS.destination });

// ===== 目录分组 =====
const CATEGORY_ORDER = ['assignment', 'uav_path', 'ugv_path', 'coordination', 'safety'];

const groupedCatalog = computed(() => {
  const map = new Map<string, AlgorithmDefinition[]>();
  for (const def of catalog.value) {
    if (!map.has(def.category)) map.set(def.category, []);
    map.get(def.category)!.push(def);
  }
  const groups: Array<{ category: string; label: string; items: AlgorithmDefinition[] }> = [];
  for (const cat of CATEGORY_ORDER) {
    if (map.has(cat)) {
      groups.push({ category: cat, label: categoryLabel(cat), items: map.get(cat)! });
    }
  }
  for (const [cat, items] of map) {
    if (!CATEGORY_ORDER.includes(cat)) {
      groups.push({ category: cat, label: categoryLabel(cat), items });
    }
  }
  return groups;
});

const currentSchema = computed(() => selected.value?.parameter_schema ?? EMPTY_PARAMETER_SCHEMA);
const selectedKey = computed(() =>
  selected.value ? `${selected.value.category}/${selected.value.name}/${selected.value.version}` : 'none',
);
const showPathInput = computed(() => isPathCategory(selected.value?.category ?? ''));

function isSelected(def: AlgorithmDefinition): boolean {
  return (
    selected.value?.category === def.category &&
    selected.value?.name === def.name &&
    selected.value?.version === def.version
  );
}

// ===== 加载 =====
async function loadCatalog() {
  loadingCatalog.value = true;
  try {
    const res = await getAlgorithms();
    catalog.value = unwrapResponse<AlgorithmDefinition[]>(res.data);
    if (catalog.value.length > 0 && !openGroups.value.length) {
      openGroups.value = [catalog.value[0].category];
    }
  } finally {
    loadingCatalog.value = false;
  }
}

async function loadConfigs() {
  loadingConfigs.value = true;
  try {
    const res = await getAlgorithmConfigs(props.scenarioId);
    configs.value = unwrapResponse<AlgorithmConfig[]>(res.data);
  } finally {
    loadingConfigs.value = false;
  }
}

function setSelected(def: AlgorithmDefinition, initialParams: Record<string, unknown>) {
  selected.value = def;
  params.value = { ...initialParams };
  result.value = null;
  drawResultRoutes(null);
}

function selectAlgorithm(def: AlgorithmDefinition) {
  setSelected(def, {});
}

function applyConfig(cfg: AlgorithmConfig) {
  const def = catalog.value.find(
    (d) => d.category === cfg.category && d.name === cfg.name && d.version === cfg.version,
  );
  if (!def) {
    ElMessage.warning('目录中未找到该配置对应的算法，请刷新目录');
    return;
  }
  setSelected(def, cfg.parameters ?? {});
}

// ===== 调用 =====
function buildInput(): Record<string, unknown> {
  return showPathInput.value ? buildPathInput(startCoord, destCoord) : {};
}

async function runInvoke() {
  if (!selected.value) {
    ElMessage.warning('请先选择算法');
    return;
  }
  invoking.value = true;
  result.value = null;
  try {
    const payload: AlgorithmInvocationRequest = {
      category: selected.value.category,
      name: selected.value.name,
      version: selected.value.version,
      parameters: params.value,
      input: buildInput(),
    };
    const res = await invokeAlgorithm(props.scenarioId, payload);
    result.value = unwrapResponse<AlgorithmInvocationResult>(res.data);
    drawResultRoutes(result.value);
    ElMessage.success('调用成功');
  } catch {
    // 错误已由 axios 拦截器提示
  } finally {
    invoking.value = false;
  }
}

// ===== 结果抽取 =====
function toCoords(arr: unknown): GeoCoordinate[] {
  return Array.isArray(arr) ? (arr as GeoCoordinate[]) : [];
}

/** 各类别输出中承载路线的字段（按优先级）与绘制样式 */
interface RouteProbe {
  key: string;
  kind: 'points' | 'routes';
  dashed: boolean;
}
const ROUTE_PROBES: Record<string, RouteProbe[]> = {
  uav_path: [
    { key: 'routes', kind: 'routes', dashed: false },
    { key: 'route', kind: 'points', dashed: false },
  ],
  ugv_path: [
    { key: 'route', kind: 'points', dashed: true },
    { key: 'routes', kind: 'routes', dashed: true },
  ],
  coordination: [{ key: 'plan.routes', kind: 'routes', dashed: false }],
};

function resolvePath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, seg) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[seg];
    return undefined;
  }, obj);
}

function extractRoutes(r: AlgorithmInvocationResult): PreviewRoute[] {
  const out = r.output ?? {};
  const probes = ROUTE_PROBES[r.category];
  if (!probes) return [];

  for (const probe of probes) {
    const val = resolvePath(out, probe.key);
    if (!Array.isArray(val) || val.length === 0) continue;

    if (probe.kind === 'points') {
      return [{ id: probe.key, points: toCoords(val), dashed: probe.dashed }];
    }
    return (val as Array<Record<string, unknown>>).map((item, i) => ({
      id: String(item.id ?? `${r.category}-${i}`),
      points: toCoords(item.points ?? item.route),
      dashed: probe.dashed,
    }));
  }
  return [];
}

const pathInfo = computed(() => {
  if (!result.value) return null;
  const cat = result.value.category;
  if (cat !== 'uav_path' && cat !== 'ugv_path') return null;
  const out = result.value.output ?? {};
  const routes = extractRoutes(result.value);
  const distance = out.distance_m as number | undefined;
  return {
    distanceText: distance != null ? formatDistance(distance) : '—',
    planner: (out.planner as string | undefined) ?? '—',
    accessText:
      out.access_distance_m != null ? formatDistance(out.access_distance_m as number) : '—',
    routeCount: routes.length,
    pointCount: routes.reduce((n, r) => n + r.points.length, 0),
  };
});

const assignmentRows = computed<Array<Record<string, unknown>>>(() => {
  if (!result.value || result.value.category !== 'assignment') return [];
  const assignments = result.value.output?.assignments;
  return Array.isArray(assignments) ? (assignments as Array<Record<string, unknown>>) : [];
});

const safetyInfo = computed(() => {
  if (!result.value || result.value.category !== 'safety') return null;
  const out = result.value.output ?? {};
  const violations = out.violations;
  return {
    safe: out.safe === true,
    violations: Array.isArray(violations) ? (violations as Array<Record<string, unknown>>) : [],
  };
});

const coordInfo = computed(() => {
  if (!result.value || result.value.category !== 'coordination') return null;
  return (result.value.output?.plan as Record<string, unknown> | undefined) ?? null;
});

// ===== 地图 =====
function onMapReady(v: Cesium.Viewer) {
  viewer.value = v;
}
function drawResultRoutes(r: AlgorithmInvocationResult | null) {
  if (!viewer.value) return;
  if (!r) {
    clearPreview(viewer.value);
    return;
  }
  const routes = extractRoutes(r);
  if (routes.length) drawRoutes(viewer.value, routes);
  else clearPreview(viewer.value);
}
function clearMap() {
  clearPreview(viewer.value);
  result.value = null;
}

// ===== 场景配置 =====
async function addConfig() {
  if (!selected.value) return;
  const sel = selected.value;
  const slot = slotOf(sel.category);

  // 槽位互斥：同一执行槽位（routing 归入 uav_path）只保留一个算法配置
  const existing = configs.value.find((c) => slotOf(c.category) === slot);
  if (existing) {
    const isSame =
      existing.category === sel.category &&
      existing.name === sel.name &&
      existing.version === sel.version;
    if (isSame) {
      ElMessage.info('该算法已在场景配置中');
      return;
    }
    try {
      await ElMessageBox.confirm(
        `「${categoryLabel(slot)}」槽位已配置 ${categoryLabel(existing.category)}/${existing.name}，是否替换为「${sel.title || sel.name}」？`,
        '槽位互斥',
        { type: 'warning', confirmButtonText: '替换', cancelButtonText: '取消' },
      );
    } catch {
      return; // 用户取消
    }
    await deleteAlgorithmConfig(props.scenarioId, existing.id);
    const idx = configs.value.findIndex((c) => c.id === existing.id);
    if (idx >= 0) configs.value.splice(idx, 1);
  }

  const res = await createAlgorithmConfig(props.scenarioId, {
    category: sel.category,
    name: sel.name,
    version: sel.version,
    parameters: params.value,
    enabled: true,
  });
  configs.value.push(unwrapResponse<AlgorithmConfig>(res.data));
  ElMessage.success('已加入场景算法配置');
}

async function toggleConfig(cfg: AlgorithmConfig, value: boolean | string | number) {
  const prev = cfg.enabled;
  cfg.enabled = value === true; // 乐观更新
  try {
    await updateAlgorithmConfig(props.scenarioId, cfg.id, { enabled: cfg.enabled });
  } catch {
    cfg.enabled = prev; // 失败回滚
  }
}

async function removeConfig(cfg: AlgorithmConfig) {
  await deleteAlgorithmConfig(props.scenarioId, cfg.id);
  const idx = configs.value.findIndex((c) => c.id === cfg.id);
  if (idx >= 0) configs.value.splice(idx, 1);
  ElMessage.success('已删除配置');
}

onMounted(() => {
  loadCatalog();
  loadConfigs();
});

watch(
  () => props.scenarioId,
  () => {
    loadConfigs();
    result.value = null;
    drawResultRoutes(null);
  },
);

// 暴露刷新方法，供父组件在切换 Tab 时同步「我的算法」里的新建/删除/配置变更
defineExpose({ loadCatalog, loadConfigs });
</script>

<style scoped>
.exp {
  height: 100%;
}
.exp__main {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.exp__left {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.exp__right {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.exp__card :deep(.el-card__header) {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.exp__card-title {
  font-weight: 600;
  color: #303133;
}
.exp__group-count {
  margin-left: 8px;
  color: #909399;
  font-size: 12px;
}
.exp__algo {
  padding: 8px 12px;
  border-radius: 4px;
  cursor: pointer;
  transition: background 0.15s;
}
.exp__algo:hover {
  background: #f5f7fa;
}
.exp__algo--active {
  background: #ecf5ff;
}
.exp__algo-name {
  color: #303133;
  font-weight: 500;
}
.exp__algo-meta {
  color: #909399;
  font-size: 12px;
}
.exp__desc {
  margin: 0 0 12px;
  color: #606266;
  font-size: 13px;
  line-height: 1.6;
}
.exp__path-form {
  margin-bottom: 4px;
}
.exp__actions {
  margin-top: 12px;
  display: flex;
  gap: 8px;
}
.exp__preview {
  margin-top: 16px;
}
.exp__map {
  height: 680px;
}
.exp__result-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.exp__result-duration {
  color: #909399;
  font-size: 13px;
}
.exp__result-sub {
  margin-bottom: 8px;
}
.exp__desc-block {
  margin-bottom: 12px;
}
.exp__raw {
  margin-top: 12px;
}
.exp__raw-pre {
  max-height: 260px;
  overflow: auto;
  font-size: 12px;
  background: #f5f7fa;
  padding: 8px;
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
