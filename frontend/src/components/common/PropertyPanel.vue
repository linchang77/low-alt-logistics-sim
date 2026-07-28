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

        <!-- 位置信息（只读） -->
        <el-form-item label="经度">
          <el-input :model-value="formattedCoord.lon" disabled />
        </el-form-item>
        <el-form-item label="纬度">
          <el-input :model-value="formattedCoord.lat" disabled />
        </el-form-item>
        <el-form-item label="高度 (m)">
          <el-input-number v-model="form.altitude_m" :step="1" style="width:100%" />
        </el-form-item>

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
      </el-form>

      <p class="entity-id">ID: {{ entityId }}</p>
    </div>

    <div class="panel-footer">
      <el-button size="small" @click="$emit('cancel')">取消</el-button>
      <el-button size="small" type="danger" @click="$emit('delete')">删除</el-button>
      <el-button size="small" type="primary" @click="handleSave">保存</el-button>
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
  }>(),
  {
    entityName: '',
    entityType: '未知',
    entityProps: () => ({}),
  },
);

const emit = defineEmits<{
  save: [data: { name: string; props: Record<string, unknown> }];
  delete: [];
  cancel: [];
}>();

// 表单
const form = ref({
  name: props.entityName,
  altitude_m: (props.entityProps.altitude_m as number) || 0,
  capacity: (props.entityProps.capacity as number) || 100,
  default_demand: (props.entityProps.default_demand as number) || 5,
});

const formattedCoord = computed(() => ({
  lon: typeof props.entityProps.lon === 'number' ? props.entityProps.lon.toFixed(6) : '-',
  lat: typeof props.entityProps.lat === 'number' ? props.entityProps.lat.toFixed(6) : '-',
}));

// 监听 props 变化同步表单
watch(
  () => [props.entityId, props.entityName, props.entityProps],
  () => {
    form.value.name = props.entityName;
    form.value.altitude_m = (props.entityProps.altitude_m as number) || 0;
    form.value.capacity = (props.entityProps.capacity as number) || 100;
    form.value.default_demand = (props.entityProps.default_demand as number) || 5;
  },
);

function handleSave() {
  emit('save', {
    name: form.value.name,
    props: {
      altitude_m: form.value.altitude_m,
      capacity: form.value.capacity,
      default_demand: form.value.default_demand,
    },
  });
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
