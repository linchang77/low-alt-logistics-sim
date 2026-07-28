<template>
  <div class="geojson-editor">
    <div class="editor-toolbar">
      <el-button size="small" @click="doFormat">格式化</el-button>
      <el-button size="small" @click="doValidate">校验</el-button>
      <el-tag v-if="validation" size="small" :type="validation.valid ? 'success' : 'danger'" effect="dark">
        {{ validation.valid ? '✓ 合法' : `✗ ${validation.error}` }}
      </el-tag>
    </div>
    <el-input
      v-model="localJson"
      type="textarea"
      :rows="rows"
      placeholder='输入 GeoJSON，例如：&#10;{"type": "FeatureCollection", "features": [...]}'
      class="editor-textarea"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { ElMessage } from 'element-plus';

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    rows?: number;
  }>(),
  {
    modelValue: '',
    rows: 8,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const localJson = ref(props.modelValue);
const validation = ref<{ valid: boolean; error?: string } | null>(null);

watch(localJson, (v) => {
  validation.value = null;
  emit('update:modelValue', v);
});

watch(
  () => props.modelValue,
  (v) => {
    if (v !== localJson.value) localJson.value = v;
  },
);

function doValidate() {
  try {
    JSON.parse(localJson.value);
    validation.value = { valid: true };
  } catch (e) {
    validation.value = { valid: false, error: (e as Error).message };
  }
}

function doFormat() {
  try {
    const obj = JSON.parse(localJson.value);
    localJson.value = JSON.stringify(obj, null, 2);
    validation.value = { valid: true };
    ElMessage.success('格式化成功');
  } catch {
    ElMessage.error('JSON 格式不合法，无法格式化');
  }
}
</script>

<style scoped>
.geojson-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.editor-textarea {
  font-family: 'Courier New', monospace;
  font-size: 13px;
}
</style>
