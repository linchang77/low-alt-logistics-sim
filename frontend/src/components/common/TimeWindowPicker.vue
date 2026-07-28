<template>
  <div class="time-window-picker">
    <div class="picker-row">
      <div class="picker-field">
        <label>开始时间</label>
        <el-time-picker
          v-model="localStart"
          placeholder="选择开始时间"
          format="HH:mm"
          value-format="HH:mm"
          size="small"
          style="width:100%"
        />
      </div>
      <span class="separator">—</span>
      <div class="picker-field">
        <label>结束时间</label>
        <el-time-picker
          v-model="localEnd"
          placeholder="选择结束时间"
          format="HH:mm"
          value-format="HH:mm"
          size="small"
          style="width:100%"
        />
      </div>
    </div>
    <el-button text size="small" v-if="localStart || localEnd" @click="clear">清除</el-button>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue?: { start?: string; end?: string };
  }>(),
  {
    modelValue: () => ({ start: '', end: '' }),
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: { start: string; end: string }];
}>();

const localStart = ref(props.modelValue.start || '');
const localEnd = ref(props.modelValue.end || '');

watch([localStart, localEnd], ([start, end]) => {
  emit('update:modelValue', { start, end });
});

watch(
  () => props.modelValue,
  (v) => {
    localStart.value = v.start || '';
    localEnd.value = v.end || '';
  },
);

function clear() {
  localStart.value = '';
  localEnd.value = '';
}
</script>

<style scoped>
.time-window-picker {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.picker-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.picker-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
}

.picker-field label {
  font-size: 11px;
  color: #9090a0;
}

.separator {
  color: #666;
  margin-top: 14px;
}
</style>
