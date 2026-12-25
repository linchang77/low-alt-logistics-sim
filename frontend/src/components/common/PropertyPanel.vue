<template>
  <div class="property-panel">
    <div class="panel-header">
      <div>
        <el-tag size="small" effect="dark" :type="entityType === '仓库' ? 'primary' : entityType === '客户点' ? 'success' : entityType === '起降点' ? 'warning' : entityType === '汇合点' ? '' : 'info'">
          {{ entityType }}
        </el-tag>
      </div>
      <el-button text size="small" @click="$emit('cancel')">
        <el-icon><Close /></el-icon>
      </el-button>
    </div>

    <div class="panel-body">
      <el-form :model="form" label-width="70px" label-position="left" size="small">
        <el-form-item label="名称">
          <el-input v-model="form.name" />
        </el-form-item>

        <!-- 点对象：位置信息（只读） -->
        <template v-if="isPointObject">
          <el-form-item label="经度">
            <el-input :model-value="formattedCoord.lon" disabled />
          </el-form-item>
          <el-form-item label="纬度">
            <el-input :model-value="formattedCoord.lat" disabled />
          </el-form-item>
          <el-form-item label="高度 (m)">
            <el-input-number v-model="form.altitude_m" :min="0" :max="9999" :step="1" style="width:100%" />
          </el-form-item>
        </template>

        <!-- 仓库特有 -->
        <el-form-item v-if="entityType === '仓库'" label="容量">
          <el-input-number v-model="form.capacity" :min="1" :max="99999" style="width:100%" />
        </el-form-item>

        <!-- 客户点特有 -->
        <el-form-item v-if="entityType === '客户点'" label="默认需求">
          <el-input-number v-model="form.default_demand" :min="0" :max="9999" style="width:100%" />
        </el-form-item>

        <!-- 起降点特有 -->
        <el-form-item v-if="entityType === '起降点'" label="容量">
          <el-input-number v-model="form.capacity" :min="1" :max="100" style="width:100%" />
        </el-form-item>

        <!-- 限高区特有：后端 height_zones 必须带 min_height_m / max_height_m -->
        <template v-if="entityType === '限高区'">
          <el-form-item label="最低高度">
            <el-input-number v-model="form.min_height_m" :min="0" :max="9999" :step="10" style="width:100%" />
          </el-form-item>
          <el-form-item label="最高高度">
            <el-input-number v-model="form.max_height_m" :min="0" :max="9999" :step="10" style="width:100%" />
          </el-form-item>
        </template>

        <!-- 面对象共有的生效时间 -->
        <template v-if="isAreaObject">
          <el-form-item label="生效开始">
            <el-time-picker
              v-model="form.active_start"
              placeholder="留空表示始终生效"
              style="width:100%"
              format="HH:mm"
              value-format="HH:mm"
            />
          </el-form-item>
          <el-form-item label="生效结束">
            <el-time-picker
              v-model="form.active_end"
              placeholder="留空表示始终生效"
              style="width:100%"
              format="HH:mm"
              value-format="HH:mm"
            />
          </el-form-item>
        </template>
      </el-form>

      <p class="entity-id">ID: {{ entityId }}</p>
    </div>

    <div class="panel-footer">
      <el-button size="small" @click="$emit('cancel')">取消</el-button>
      <el-button size="small" type="danger" @click="$emit('delete')">删除</el-button>
      <el-button size="small" type="primary" :loading="saving" @click="handleSave">保存</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Close } from '@element-plus/icons-vue';

const props = withDefaults(
  defineProps<{
    entityId: string;
    entityName?: string;
    entityType?: string;
    entityProps?: Record<string, unknown>;
    saving?: boolean;
  }>(),
  {
    entityName: '',
    entityType: '未知',
    entityProps: () => ({}),
    saving: false,
  },
);

const emit = defineEmits<{
  save: [data: { name: string; props: Record<string, unknown> }];
  delete: [];
  cancel: [];
}>();

/** 点对象：有 position，属性面板里能改高度 */
const isPointObject = computed(() =>
  ['仓库', '客户点', '起降点', '汇合点'].includes(props.entityType),
);

/** 面对象：有 polygon，能填生效时间 */
const isAreaObject = computed(() => ['限高区', '禁飞区'].includes(props.entityType));

// 表单里这些字段的兜底默认值（对象没这个字段时显示的初值）
const DEFAULTS = {
  altitude_m: 0,
  capacity: 100,
  default_demand: 5,
} as const;

// 表单
const form = ref({
  name: props.entityName,
  altitude_m: 0,
  capacity: 100,
  default_demand: 5,
  min_height_m: 0,
  max_height_m: 300,
  active_start: '',
  active_end: '',
});

/** syncForm 当时的后端属性，用来判断某个字段到底是用户填的，还是只是面板的兜底默认值 */
const original = ref<Record<string, unknown>>({});

const formattedCoord = computed(() => ({
  lon: typeof props.entityProps.lon === 'number' ? props.entityProps.lon.toFixed(6) : '-',
  lat: typeof props.entityProps.lat === 'number' ? props.entityProps.lat.toFixed(6) : '-',
}));

/** 从 props 同步到表单。用 ?? 而不是 ||，否则 0 会被当成空值 */
function syncForm() {
  const p = props.entityProps;
  form.value.name = props.entityName;
  form.value.altitude_m = (p.altitude_m as number) ?? 0;
  form.value.capacity = (p.capacity as number) ?? 100;
  form.value.default_demand = (p.default_demand as number) ?? 5;
  form.value.min_height_m = (p.min_height_m as number) ?? 0;
  form.value.max_height_m = (p.max_height_m as number) ?? 300;
  form.value.active_start = (p.active_start as string) ?? '';
  form.value.active_end = (p.active_end as string) ?? '';
  original.value = { ...p };
}

/**
 * 该不该提交这个字段。
 *
 * 后端本来就是整袋 properties 覆盖写，所以漏提交会把已有字段清掉——
 * 但反过来「无脑提交」也不行：仓库没填过容量时面板显示 100，
 * 直接提交就等于替用户凭空填了个 100。只有后端本来就有、或者用户改过才提交。
 */
function shouldSubmit(key: keyof typeof DEFAULTS, value: number): boolean {
  return original.value[key] !== undefined || value !== DEFAULTS[key];
}

watch(() => [props.entityId, props.entityName, props.entityProps], syncForm, { immediate: true });

/**
 * 只提交当前类型真正拥有的字段。
 * 以前无论什么对象都提交 altitude_m / capacity / default_demand，
 * 限高区提交时就会平白多出几个后端不认识的属性。
 */
function handleSave() {
  const out: Record<string, unknown> = {};

  if (isPointObject.value) {
    if (shouldSubmit('altitude_m', form.value.altitude_m)) {
      out.altitude_m = form.value.altitude_m;
    }
    if (props.entityType === '仓库' || props.entityType === '起降点') {
      if (shouldSubmit('capacity', form.value.capacity)) out.capacity = form.value.capacity;
    } else if (props.entityType === '客户点') {
      if (shouldSubmit('default_demand', form.value.default_demand)) {
        out.default_demand = form.value.default_demand;
      }
    }
  }

  // 限高区这两个字段后端是必填，必须提交，哪怕用户没动过
  if (props.entityType === '限高区') {
    out.min_height_m = form.value.min_height_m;
    out.max_height_m = form.value.max_height_m;
  }

  if (isAreaObject.value) {
    // 总是提交，哪怕是空串：后端 PATCH 是整体替换，
    // 不提交就没法把已经填过的生效时间清空。
    out.active_start = form.value.active_start || '';
    out.active_end = form.value.active_end || '';
  }

  emit('save', { name: form.value.name, props: out });
}
</script>

<style scoped>
.property-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid #e4e7ed;
}
.panel-body {
  flex: 1;
  padding: 12px 0;
}
.entity-id {
  font-size: 11px;
  color: #909399;
  font-family: 'Courier New', monospace;
  word-break: break-all;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid #e4e7ed;
}
.panel-footer {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
  padding-top: 8px;
  border-top: 1px solid #e4e7ed;
}
</style>
