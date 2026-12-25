<template>
  <div class="airspace-layers-page">
    <!-- 工具栏 -->
    <div class="layers-toolbar">
      <span class="page-desc">
        定义低空空域高度层（按最低高度升序排列），相邻层边界可共用但不可重叠。
      </span>
      <el-button type="primary" size="small" @click="openCreate" :disabled="!scenarioId">
        <el-icon><Plus /></el-icon>
        新增高度层
      </el-button>
    </div>

    <!-- 方向图例 -->
    <div class="legend-bar">
      <span class="legend-label">方向图例：</span>
      <el-tag v-for="d in directionOptions" :key="d.value" size="small" type="info" effect="plain">
        {{ d.icon }} {{ d.label }}
      </el-tag>
    </div>

    <!-- 高度层表格 -->
    <el-table
      :data="sortedLayers"
      style="width: 100%"
      size="small"
      stripe
      border
      max-height="400"
      v-loading="loading"
    >
      <el-table-column prop="name" label="层名" min-width="140" />
      <el-table-column label="高度范围" width="140" align="center">
        <template #default="{ row }">
          {{ getLayerProp(row, 'lower_m') }} – {{ getLayerProp(row, 'upper_m') }} m
        </template>
      </el-table-column>
      <el-table-column label="方向" width="90" align="center">
        <template #default="{ row }">
          {{ directionLabel(getLayerProp(row, 'direction')) }}
        </template>
      </el-table-column>
      <el-table-column label="允许载具" width="130" align="center">
        <template #default="{ row }">
          <el-tag
            v-for="vt in getVehicleTypes(row)"
            :key="vt"
            size="small"
            :type="vt === 'uav' ? 'primary' : 'success'"
            class="vehicle-tag"
          >
            {{ vt.toUpperCase() }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="容量" width="70" align="center">
        <template #default="{ row }">
          {{ getLayerProp(row, 'capacity') }} 架
        </template>
      </el-table-column>
      <el-table-column label="限速" width="100" align="center">
        <template #default="{ row }">
          {{ getLayerProp(row, 'speed_limit_mps') || '—' }}
          <span v-if="getLayerProp(row, 'speed_limit_mps')">m/s</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{ row }">
          <el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-popconfirm title="确定删除此高度层？" @confirm="doDelete(row.id)">
            <template #reference>
              <el-button size="small" link type="danger">删除</el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && sortedLayers.length === 0" description="暂无高度层数据" />

    <!-- 新增/编辑对话框 -->
    <el-dialog
      v-model="dialogVisible"
      :title="isEditing ? '编辑高度层' : '新增高度层'"
      width="520px"
      destroy-on-close
      :close-on-click-modal="false"
    >
      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        label-width="100px"
        label-position="right"
      >
        <el-form-item label="名称" prop="name">
          <el-input v-model="form.name" placeholder="例：L1 东向配送层" maxlength="60" />
        </el-form-item>

        <el-form-item label="最低高度" prop="lower_m">
          <el-input-number v-model="form.lower_m" :min="0" :step="5" style="width: 180px" />
          <span class="unit-hint">米（≥ 0）</span>
        </el-form-item>

        <el-form-item label="最高高度" prop="upper_m">
          <el-input-number v-model="form.upper_m" :min="1" :step="5" style="width: 180px" />
          <span class="unit-hint">米（> 最低高度）</span>
        </el-form-item>

        <el-form-item label="通行方向" prop="direction">
          <el-select v-model="form.direction" style="width: 180px">
            <el-option
              v-for="d in directionOptions"
              :key="d.value"
              :label="`${d.icon} ${d.label}`"
              :value="d.value"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="允许载具" prop="vehicle_types">
          <el-checkbox-group v-model="form.vehicle_types">
            <el-checkbox value="uav">UAV 无人机</el-checkbox>
            <el-checkbox value="ugv">UGV 无人车</el-checkbox>
          </el-checkbox-group>
        </el-form-item>

        <el-form-item label="容量" prop="capacity">
          <el-input-number v-model="form.capacity" :min="1" :step="1" style="width: 180px" />
          <span class="unit-hint">架</span>
        </el-form-item>

        <el-form-item label="限速" prop="speed_limit_mps">
          <el-input-number v-model="form.speed_limit_mps" :min="0" :step="1" style="width: 180px" />
          <span class="unit-hint">m/s（可选，0 表示不限速）</span>
        </el-form-item>

        <el-form-item label="图例锚点" prop="anchor_lon">
          <div class="anchor-row">
            <span style="width:20px">经</span>
            <el-input-number
              v-model="form.anchor_lon"
              :min="-180"
              :max="180"
              :precision="4"
              :step="0.01"
              size="small"
              style="width: 160px"
            />
            <span style="width:20px;margin-left:8px">纬</span>
            <el-input-number
              v-model="form.anchor_lat"
              :min="-90"
              :max="90"
              :precision="4"
              :step="0.01"
              size="small"
              style="width: 160px"
            />
            <span class="unit-hint" style="margin-left:4px">可选，用于地图图例定位</span>
          </div>
        </el-form-item>
      </el-form>

      <!-- 区间重叠提示 -->
      <el-alert
        v-if="overlapWarning"
        :title="overlapWarning"
        type="warning"
        show-icon
        :closable="false"
        style="margin-bottom: 8px"
      />

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="doSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  getObjects,
  createObject,
  updateObject,
  deleteObject,
} from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { DEFAULT_CENTER } from '@/utils/coord';
import type { MapObject } from '@/types/index';
import type { FormInstance, FormRules } from 'element-plus';

const props = defineProps<{
  scenarioId: string;
}>();

// --- 数据 ---
const loading = ref(false);
const saving = ref(false);
const layers = ref<MapObject[]>([]);
const dialogVisible = ref(false);
const isEditing = ref(false);
const editingId = ref<string | null>(null);
const formRef = ref<FormInstance>();
const overlapWarning = ref('');

// --- 方向选项 ---
const directionOptions = [
  { value: 'both', label: '双向', icon: '↔' },
  { value: 'northbound', label: '北向', icon: '↑' },
  { value: 'southbound', label: '南向', icon: '↓' },
  { value: 'eastbound', label: '东向', icon: '→' },
  { value: 'westbound', label: '西向', icon: '←' },
] as const;

function directionLabel(dir: unknown): string {
  const s = String(dir ?? '');
  const found = directionOptions.find((d) => d.value === s);
  return found ? `${found.icon} ${found.label}` : s;
}

// --- 表单 ---
interface LayerForm {
  name: string;
  lower_m: number;
  upper_m: number;
  direction: string;
  vehicle_types: string[];
  capacity: number;
  speed_limit_mps: number;
  anchor_lon: number;
  anchor_lat: number;
}

const defaultForm = (): LayerForm => ({
  name: '',
  lower_m: 0,
  upper_m: 60,
  direction: 'both',
  vehicle_types: ['uav'],
  capacity: 5,
  speed_limit_mps: 0,
  anchor_lon: DEFAULT_CENTER.lon,
  anchor_lat: DEFAULT_CENTER.lat,
});

const form = ref<LayerForm>(defaultForm());

const formRules: FormRules<LayerForm> = {
  name: [{ required: true, message: '请输入高度层名称', trigger: 'blur' }],
  lower_m: [{ required: true, message: '请输入最低高度', trigger: 'blur' }],
  upper_m: [{ required: true, message: '请输入最高高度', trigger: 'blur' }],
  vehicle_types: [{ required: true, message: '至少选择一种载具', trigger: 'change' }],
  capacity: [{ required: true, message: '请输入容量', trigger: 'blur' }],
};

// --- 排序后的高度层 ---
const sortedLayers = computed(() => {
  return [...layers.value].sort((a, b) => {
    const aLower = (a.properties as Record<string, unknown>).lower_m as number;
    const bLower = (b.properties as Record<string, unknown>).lower_m as number;
    return (aLower || 0) - (bLower || 0);
  });
});

// --- 辅助函数 ---
function getLayerProp(layer: MapObject, prop: string): unknown {
  return (layer.properties as Record<string, unknown>)[prop];
}

function getVehicleTypes(layer: MapObject): string[] {
  const v = getLayerProp(layer, 'vehicle_types');
  return Array.isArray(v) ? (v as string[]) : [];
}

// --- 数据加载 ---
async function loadLayers() {
  if (!props.scenarioId) {
    layers.value = [];
    return;
  }
  loading.value = true;
  try {
    const res = await getObjects(props.scenarioId);
    const objs = unwrapResponse(res.data);
    layers.value = (objs as Record<string,MapObject[]>).airspace_layers || [];
  } catch {
    layers.value = [];
  } finally {
    loading.value = false;
  }
}

watch(() => props.scenarioId, () => {
  loadLayers();
}, { immediate: true });

// --- 重叠检查 ---
function checkOverlap(lower: number, upper: number, excludeId?: string): string | null {
  for (const layer of layers.value) {
    if (excludeId && layer.id === excludeId) continue;
    const props = layer.properties as Record<string, unknown>;
    const l = props.lower_m as number;
    const u = props.upper_m as number;
    // 重叠条件：新区间 lower < 已有层 upper 且 新区间 upper > 已有层 lower
    if (lower < u && upper > l) {
      return `与已有层「${layer.name}」(${l}-${u}m) 重叠，请调整高度范围`;
    }
  }
  return null;
}

// --- CRUD 操作 ---
function openCreate() {
  isEditing.value = false;
  editingId.value = null;
  form.value = defaultForm();
  overlapWarning.value = '';
  dialogVisible.value = true;
}

function openEdit(row: MapObject) {
  isEditing.value = true;
  editingId.value = row.id;
  const p = row.properties as Record<string, unknown>;
  form.value = {
    name: row.name,
    lower_m: (p.lower_m as number) || 0,
    upper_m: (p.upper_m as number) || 60,
    direction: (p.direction as string) || 'both',
    vehicle_types: (p.vehicle_types as string[]) || ['uav'],
    capacity: (p.capacity as number) || 5,
    speed_limit_mps: (p.speed_limit_mps as number) || 0,
    anchor_lon: row.position ? row.position.lon : DEFAULT_CENTER.lon,
    anchor_lat: row.position ? row.position.lat : DEFAULT_CENTER.lat,
  };
  overlapWarning.value = '';
  dialogVisible.value = true;
}

async function doSave() {
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) return;

  const { lower_m, upper_m } = form.value;
  if (upper_m <= lower_m) {
    ElMessage.warning('最高高度必须大于最低高度');
    return;
  }

  // 前端重叠检查
  const overlap = checkOverlap(lower_m, upper_m, editingId.value ?? undefined);
  if (overlap) {
    overlapWarning.value = overlap;
    return;
  }
  overlapWarning.value = '';

  saving.value = true;
  try {
    const body = {
      name: form.value.name,
      position: {
        lon: form.value.anchor_lon,
        lat: form.value.anchor_lat,
        altitude_m: Math.round((form.value.lower_m + form.value.upper_m) / 2),
      },
      properties: {
        lower_m: form.value.lower_m,
        upper_m: form.value.upper_m,
        direction: form.value.direction,
        vehicle_types: form.value.vehicle_types,
        capacity: form.value.capacity,
        speed_limit_mps: form.value.speed_limit_mps > 0 ? form.value.speed_limit_mps : undefined,
      },
    };

    if (isEditing.value && editingId.value) {
      await updateObject(props.scenarioId, 'airspace_layers', editingId.value, body);
      ElMessage.success('高度层已更新');
    } else {
      await createObject(props.scenarioId, 'airspace_layers', body);
      ElMessage.success('高度层已创建');
    }
    dialogVisible.value = false;
    await loadLayers();
  } catch {
    // 错误由 client 拦截器统一处理，保留表单输入
    // AIRSPACE_ERROR 时后端返回的 message 会显示在 ElMessage 中
  } finally {
    saving.value = false;
  }
}

async function doDelete(id: string) {
  try {
    await deleteObject(props.scenarioId, 'airspace_layers', id);
    ElMessage.success('高度层已删除');
    await loadLayers();
  } catch {
    // 错误已由拦截器处理
  }
}
</script>

<style scoped>
.airspace-layers-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.layers-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.page-desc {
  font-size: 13px;
  color: #909399;
}

.legend-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}

.legend-label {
  font-size: 12px;
  color: #909399;
}

.vehicle-tag {
  margin: 0 2px;
}

.unit-hint {
  margin-left: 8px;
  font-size: 12px;
  color: #909399;
}

.anchor-row {
  display: flex;
  align-items: center;
  gap: 0;
  font-size: 13px;
  color: #606266;
}
</style>
