<template>
  <el-form label-width="150px" size="small">
    <el-form-item v-for="f in fields" :key="f.key" :label="f.label">
      <!-- enum：下拉框 -->
      <el-select
        v-if="isSelect(f.prop)"
        :model-value="values[f.key]"
        style="width: 100%"
        @update:model-value="(v: unknown) => setValue(f.key, v)"
      >
        <el-option
          v-for="opt in f.prop.enum"
          :key="String(opt)"
          :label="String(opt)"
          :value="opt"
        />
      </el-select>

      <!-- boolean：开关 -->
      <el-switch
        v-else-if="isBoolean(f.prop)"
        :model-value="Boolean(values[f.key])"
        @update:model-value="(v: unknown) => setValue(f.key, v)"
      />

      <!-- number / integer：数字框 -->
      <el-input-number
        v-else-if="isNumber(f.prop)"
        :model-value="Number(values[f.key] ?? 0)"
        :min="f.prop.minimum"
        :max="f.prop.maximum"
        :step="f.prop.type === 'integer' ? 1 : 0.1"
        :precision="f.prop.type === 'integer' ? 0 : undefined"
        style="width: 100%"
        @update:model-value="(v: unknown) => setValue(f.key, v)"
      />

      <!-- string / 其他：文本输入 -->
      <el-input
        v-else
        :model-value="String(values[f.key] ?? '')"
        @update:model-value="(v: unknown) => setValue(f.key, v)"
      />
    </el-form-item>

    <el-empty
      v-if="fields.length === 0"
      description="该算法无可配置参数"
      :image-size="56"
    />
  </el-form>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { JsonSchema, ParameterProperty } from '@/types/index';

const props = defineProps<{
  /** JSON Schema 参数定义 */
  schema: JsonSchema;
  /** 当前参数值（用于初始化默认值） */
  modelValue: Record<string, unknown>;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown>];
}>();

interface Field {
  key: string;
  prop: ParameterProperty;
  label: string;
}

const fields = computed<Field[]>(() => {
  const properties = props.schema?.properties ?? {};
  return Object.entries(properties).map(([key, prop]) => ({
    key,
    prop,
    label: prop.title || key,
  }));
});

const values = ref<Record<string, unknown>>(buildInitial());

function buildInitial(): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const f of fields.value) {
    const cur = props.modelValue ? props.modelValue[f.key] : undefined;
    next[f.key] = cur !== undefined && cur !== null ? cur : defaultValueFor(f.prop);
  }
  return next;
}

function defaultValueFor(prop: ParameterProperty): unknown {
  if (prop.default !== undefined && prop.default !== null) return prop.default;
  if (prop.enum && prop.enum.length > 0) return prop.enum[0];
  if (prop.type === 'boolean') return false;
  if (prop.type === 'integer' || prop.type === 'number') return prop.minimum ?? 0;
  return '';
}

function isSelect(prop: ParameterProperty): boolean {
  return !!prop.enum && prop.enum.length > 0;
}
function isBoolean(prop: ParameterProperty): boolean {
  return prop.type === 'boolean';
}
function isNumber(prop: ParameterProperty): boolean {
  return prop.type === 'number' || prop.type === 'integer';
}

function setValue(key: string, value: unknown): void {
  values.value[key] = value;
  emit('update:modelValue', { ...values.value });
}
</script>
