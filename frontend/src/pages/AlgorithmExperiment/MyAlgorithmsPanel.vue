<template>
  <div class="mine">
    <div class="mine__toolbar">
      <el-select
        v-model="filterCategory"
        placeholder="全部类别"
        clearable
        style="width: 180px"
        @change="loadList"
      >
        <el-option v-for="o in CATEGORY_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
      </el-select>
      <el-select
        v-model="filterStatus"
        placeholder="全部状态"
        clearable
        style="width: 160px"
        @change="loadList"
      >
        <el-option v-for="(label, val) in USER_ALGORITHM_STATUS_LABELS" :key="val" :label="label" :value="val" />
      </el-select>
      <div class="mine__spacer" />
      <el-button type="primary" @click="openCreate">新建算法</el-button>
    </div>

    <el-table v-loading="loading" :data="list" size="default">
      <el-table-column label="算法" min-width="160">
        <template #default="{ row }">
          <div class="mine__name">{{ row.title || row.name }}</div>
          <div class="mine__meta">{{ row.name }} · v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="类别" width="120">
        <template #default="{ row }">
          <el-tag size="small" :type="categoryTag(row.category)" effect="plain">
            {{ categoryLabel(row.category) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="执行方式" width="120">
        <template #default="{ row }">
          {{ executionTypeLabel(row.execution_type) }}
        </template>
      </el-table-column>
      <el-table-column label="状态" width="120">
        <template #default="{ row }">
          <el-tooltip :disabled="row.status !== 'invalid' || !row.validation_error" :content="row.validation_error">
            <el-tag size="small" :type="statusTag(row.status)">
              {{ statusLabel(row.status) }}
            </el-tag>
          </el-tooltip>
        </template>
      </el-table-column>
      <el-table-column label="更新时间" width="170">
        <template #default="{ row }">{{ formatDateTime(row.updated_at) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="300" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" :disabled="row.status === 'validating'" @click="doValidate(row)">
            校验
          </el-button>
          <el-button link type="primary" size="small" :disabled="row.status !== 'ready'" @click="openTest(row)">
            测试
          </el-button>
          <el-button link type="primary" size="small" :disabled="row.status !== 'ready'" @click="addToScenario(row)">
            配置进场景
          </el-button>
          <el-button link type="danger" size="small" @click="doDelete(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty><el-empty description="暂无自定义算法" :image-size="60" /></template>
    </el-table>

    <!-- 新建算法 -->
    <el-dialog v-model="createVisible" title="新建算法" width="720px" :close-on-click-modal="false">
      <el-tabs v-model="createTab">
        <el-tab-pane label="Python 源码" name="python" />
        <el-tab-pane label="Docker 镜像" name="docker" />
        <el-tab-pane label="外部 HTTP 服务" name="http" />
      </el-tabs>

      <el-form label-width="120px" size="default">
        <el-form-item label="算法名称" required>
          <el-input v-model="form.name" placeholder="字母开头，仅含字母/数字/_-" />
        </el-form-item>
        <el-form-item label="算法类别" required>
          <el-select v-model="form.category" style="width: 100%">
            <el-option v-for="o in CATEGORY_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="版本">
          <el-input v-model="form.version" placeholder="默认 1.0.0" />
        </el-form-item>
        <el-form-item label="标题" required>
          <el-input v-model="form.title" placeholder="算法显示名" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" />
        </el-form-item>

        <!-- Python 源码 -->
        <template v-if="createTab === 'python'">
          <el-form-item label="输入方式">
            <el-radio-group v-model="sourceMode">
              <el-radio value="paste">粘贴源码</el-radio>
              <el-radio value="upload">上传 .py 文件</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item v-if="sourceMode === 'paste'" label="源码">
            <el-input v-model="form.source_code" type="textarea" :rows="8" placeholder="def run(input_data, parameters): ..." />
          </el-form-item>
          <el-form-item v-else label="源码文件">
            <el-upload
              drag
              :auto-upload="false"
              :limit="1"
              accept=".py"
              :on-change="onPyFileChange"
              :on-remove="() => (pyFile = null)"
            >
              <el-icon style="font-size: 32px"><UploadFilled /></el-icon>
              <div class="el-upload__text">拖拽 <em>.py</em> 文件到此处，或<em>点击上传</em></div>
            </el-upload>
          </el-form-item>
        </template>

        <!-- Docker 镜像 -->
        <template v-else-if="createTab === 'docker'">
          <el-form-item label="镜像文件" required>
            <el-upload
              drag
              :auto-upload="false"
              :limit="1"
              accept=".tar,.tar.gz,.tgz"
              :on-change="onDockerFileChange"
              :on-remove="() => (dockerFile = null)"
            >
              <el-icon style="font-size: 32px"><UploadFilled /></el-icon>
              <div class="el-upload__text">拖拽 <em>.tar</em> 镜像到此处，或<em>点击上传</em></div>
            </el-upload>
          </el-form-item>
        </template>

        <!-- 外部 HTTP -->
        <template v-else>
          <el-form-item label="服务地址" required>
            <el-input v-model="form.http_url" placeholder="http://host:port/path" />
          </el-form-item>
        </template>

        <el-form-item label="参数定义">
          <el-input
            v-model="form.parameter_schema_text"
            type="textarea"
            :rows="4"
            placeholder='留空表示无参数；或粘贴 JSON Schema，如 {"type":"object","properties":{"speed":{"type":"number","default":10}}}'
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">创建</el-button>
      </template>
    </el-dialog>

    <!-- 单次测试 -->
    <el-dialog v-model="testVisible" title="单次测试" width="640px" :close-on-click-modal="false">
      <el-alert
        v-if="!scenarioId"
        type="warning"
        :closable="false"
        show-icon
        title="请先在页面顶部选择一个场景"
        style="margin-bottom: 12px"
      />

      <template v-if="testTarget">
        <div class="mine__test-head">
          <span class="mine__test-title">{{ testTarget.title || testTarget.name }}</span>
          <el-tag size="small" type="info">{{ testTarget.category }}/{{ testTarget.name }} v{{ testTarget.version }}</el-tag>
        </div>

        <el-form v-if="isPathCategory(testTarget.category)" label-width="120px" size="small">
          <el-form-item label="起点经度">
            <el-input-number v-model="testStart.lon" :precision="6" :step="0.001" style="width: 100%" />
          </el-form-item>
          <el-form-item label="起点纬度">
            <el-input-number v-model="testStart.lat" :precision="6" :step="0.001" style="width: 100%" />
          </el-form-item>
          <el-form-item label="终点经度">
            <el-input-number v-model="testDest.lon" :precision="6" :step="0.001" style="width: 100%" />
          </el-form-item>
          <el-form-item label="终点纬度">
            <el-input-number v-model="testDest.lat" :precision="6" :step="0.001" style="width: 100%" />
          </el-form-item>
        </el-form>

        <JsonSchemaForm
          :key="testTarget.id"
          :schema="testTarget.parameter_schema ?? EMPTY_PARAMETER_SCHEMA"
          :model-value="testParams"
          @update:model-value="testParams = $event"
        />

        <div v-if="testResult" class="mine__test-result">
          <el-tag :type="testResult.status === 'succeeded' ? 'success' : 'danger'">
            {{ testResult.status }}
          </el-tag>
          <span class="mine__test-duration">耗时 {{ testResult.duration_ms }} ms</span>
          <pre class="mine__raw">{{ JSON.stringify(testResult.output, null, 2) }}</pre>
        </div>
      </template>

      <template #footer>
        <el-button @click="testVisible = false">关闭</el-button>
        <el-button type="primary" :disabled="!scenarioId" :loading="testLoading" @click="runTest">调用</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue';
import { ElMessage, ElMessageBox, type UploadFile } from 'element-plus';
import {
  getUserAlgorithms,
  createUserAlgorithm,
  uploadUserAlgorithmFile,
  uploadUserAlgorithmImage,
  validateUserAlgorithm,
  deleteUserAlgorithm,
  invokeAlgorithm,
  createAlgorithmConfig,
  getAlgorithmConfigs,
  deleteAlgorithmConfig,
} from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { formatDateTime } from '@/utils/format';
import {
  categoryLabel,
  categoryTag,
  isPathCategory,
  slotOf,
  buildPathInput,
  CATEGORY_OPTIONS,
  DEFAULT_PATH_ENDPOINTS,
  EXECUTION_TYPE_LABELS,
  USER_ALGORITHM_STATUS_LABELS,
  USER_ALGORITHM_STATUS_TAG,
} from '@/utils/algorithm-labels';
import JsonSchemaForm from '@/components/common/JsonSchemaForm.vue';
import type {
  JsonSchema,
  UserAlgorithm,
  UserAlgorithmCategory,
  UserAlgorithmExecutionType,
  AlgorithmInvocationResult,
  AlgorithmConfig,
} from '@/types/index';
import { EMPTY_PARAMETER_SCHEMA } from '@/types/index';

const props = defineProps<{ scenarioId: string | null }>();

const emit = defineEmits<{
  /** 场景算法配置发生变化（配置进场景 / 删除算法），通知父组件刷新固定算法页 */
  'config-changed': [];
}>();

const list = ref<UserAlgorithm[]>([]);
const loading = ref(false);
const filterCategory = ref('');
const filterStatus = ref('');

// ===== 新建 =====
const createVisible = ref(false);
const createTab = ref<'python' | 'docker' | 'http'>('python');
const sourceMode = ref<'paste' | 'upload'>('paste');
const submitting = ref(false);
const pyFile = ref<File | null>(null);
const dockerFile = ref<File | null>(null);

const form = reactive({
  name: '',
  category: 'assignment' as UserAlgorithmCategory,
  version: '1.0.0',
  title: '',
  description: '',
  source_code: '',
  http_url: '',
  parameter_schema_text: '',
});

// ===== 测试 =====
const testVisible = ref(false);
const testTarget = ref<UserAlgorithm | null>(null);
const testParams = ref<Record<string, unknown>>({});
const testResult = ref<AlgorithmInvocationResult | null>(null);
const testLoading = ref(false);
const testStart = reactive({ ...DEFAULT_PATH_ENDPOINTS.start });
const testDest = reactive({ ...DEFAULT_PATH_ENDPOINTS.destination });

// ===== 标签工具 =====
function executionTypeLabel(t: UserAlgorithmExecutionType) {
  return EXECUTION_TYPE_LABELS[t] ?? t;
}
function statusLabel(s: string) {
  return USER_ALGORITHM_STATUS_LABELS[s] ?? s;
}
function statusTag(s: string) {
  return USER_ALGORITHM_STATUS_TAG[s] ?? 'info';
}

// ===== 列表 =====
async function loadList() {
  loading.value = true;
  try {
    const res = await getUserAlgorithms({
      category: filterCategory.value || undefined,
      status: filterStatus.value || undefined,
    });
    list.value = unwrapResponse<UserAlgorithm[]>(res.data);
  } finally {
    loading.value = false;
  }
}

// ===== 上传 =====
function onPyFileChange(file: UploadFile) {
  pyFile.value = file.raw ?? null;
}
function onDockerFileChange(file: UploadFile) {
  dockerFile.value = file.raw ?? null;
}

function parseParamSchema(): JsonSchema | null {
  const text = form.parameter_schema_text.trim();
  if (!text) return EMPTY_PARAMETER_SCHEMA;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || parsed.type !== 'object') {
      ElMessage.warning('参数定义必须是 type=object 的 JSON Schema');
      return null;
    }
    return parsed as JsonSchema;
  } catch {
    ElMessage.warning('参数定义 JSON 格式不合法');
    return null;
  }
}

function resetCreateForm() {
  form.name = '';
  form.category = 'assignment';
  form.version = '1.0.0';
  form.title = '';
  form.description = '';
  form.source_code = '';
  form.http_url = '';
  form.parameter_schema_text = '';
  sourceMode.value = 'paste';
  pyFile.value = null;
  dockerFile.value = null;
}

function openCreate() {
  resetCreateForm();
  createTab.value = 'python';
  createVisible.value = true;
}

async function submitCreate() {
  if (!form.name.trim()) {
    ElMessage.warning('请填写算法名称');
    return;
  }
  if (!form.title.trim()) {
    ElMessage.warning('请填写算法标题');
    return;
  }
  const parameter_schema = parseParamSchema();
  if (parameter_schema === null) return;

  const common = {
    name: form.name.trim(),
    category: form.category,
    version: form.version.trim() || '1.0.0',
    title: form.title.trim(),
    description: form.description.trim(),
    parameter_schema,
  };

  submitting.value = true;
  try {
    let created!: UserAlgorithm;
    if (createTab.value === 'python') {
      if (sourceMode.value === 'upload') {
        if (!pyFile.value) {
          ElMessage.warning('请选择 .py 文件');
          return;
        }
        const res = await uploadUserAlgorithmFile({ file: pyFile.value, ...common });
        created = unwrapResponse<UserAlgorithm>(res.data);
      } else {
        if (!form.source_code.trim()) {
          ElMessage.warning('请粘贴源码');
          return;
        }
        const res = await createUserAlgorithm({
          ...common,
          execution_type: 'python_source',
          source_code: form.source_code,
        });
        created = unwrapResponse<UserAlgorithm>(res.data);
      }
    } else if (createTab.value === 'docker') {
      if (!dockerFile.value) {
        ElMessage.warning('请选择 .tar 镜像文件');
        return;
      }
      const res = await uploadUserAlgorithmImage({ file: dockerFile.value, ...common });
      created = unwrapResponse<UserAlgorithm>(res.data);
    } else {
      if (!form.http_url.trim()) {
        ElMessage.warning('请填写 HTTP 服务地址');
        return;
      }
      const res = await createUserAlgorithm({
        ...common,
        execution_type: 'http_service',
        http_url: form.http_url.trim(),
      });
      created = unwrapResponse<UserAlgorithm>(res.data);
    }

    list.value.unshift(created);
    ElMessage.success('创建成功');
    createVisible.value = false;
    resetCreateForm();
  } catch {
    // 拦截器已提示
  } finally {
    submitting.value = false;
  }
}

// ===== 校验 / 删除 =====
async function doValidate(row: UserAlgorithm) {
  try {
    const res = await validateUserAlgorithm(row.id);
    const updated = unwrapResponse<UserAlgorithm>(res.data);
    const idx = list.value.findIndex((a) => a.id === row.id);
    if (idx >= 0) list.value[idx] = updated;
    ElMessage.success(`校验完成：${statusLabel(updated.status)}`);
  } catch {
    // 拦截器已提示
  }
}

async function doDelete(row: UserAlgorithm) {
  try {
    await ElMessageBox.confirm(`确定删除算法「${row.title || row.name}」吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  try {
    await deleteUserAlgorithm(row.id);
  } catch {
    return; // 409 等错误已由拦截器提示（如「算法已被场景配置引用，请先删除场景配置」）
  }
  const idx = list.value.findIndex((a) => a.id === row.id);
  if (idx >= 0) list.value.splice(idx, 1);
  ElMessage.success('已删除');
  emit('config-changed');
}

// ===== 配置进场景 =====
/** 从参数 schema 推导默认参数值（default → enum[0] → 类型默认），与 JsonSchemaForm 一致 */
function defaultParamsFromSchema(schema: JsonSchema): Record<string, unknown> {
  const properties = schema?.properties ?? {};
  const out: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(properties)) {
    if (prop.default !== undefined && prop.default !== null) out[key] = prop.default;
    else if (prop.enum && prop.enum.length > 0) out[key] = prop.enum[0];
    else if (prop.type === 'boolean') out[key] = false;
    else if (prop.type === 'integer' || prop.type === 'number') out[key] = prop.minimum ?? 0;
    else out[key] = '';
  }
  return out;
}

/** 把校验通过的算法配置进当前场景（生成 algorithm-config，enabled=true） */
async function addToScenario(row: UserAlgorithm) {
  if (!props.scenarioId) {
    ElMessage.warning('请先在页面顶部选择一个场景');
    return;
  }
  const slot = slotOf(row.category);

  // 读取当前场景已有配置，做槽位互斥（同一执行槽位只保留一个算法）
  let configs: AlgorithmConfig[] = [];
  try {
    const res = await getAlgorithmConfigs(props.scenarioId);
    configs = unwrapResponse<AlgorithmConfig[]>(res.data);
  } catch {
    return; // 拦截器已提示
  }
  const existing = configs.find((c) => slotOf(c.category) === slot);
  if (existing) {
    const isSame =
      existing.category === row.category &&
      existing.name === row.name &&
      existing.version === row.version;
    if (isSame) {
      ElMessage.info('该算法已在场景配置中');
      return;
    }
    try {
      await ElMessageBox.confirm(
        `「${categoryLabel(slot)}」槽位已配置 ${categoryLabel(existing.category)}/${existing.name}，是否替换为「${row.title || row.name}」？`,
        '槽位互斥',
        { type: 'warning', confirmButtonText: '替换', cancelButtonText: '取消' },
      );
    } catch {
      return; // 用户取消
    }
    await deleteAlgorithmConfig(props.scenarioId, existing.id);
  }

  await createAlgorithmConfig(props.scenarioId, {
    category: row.category,
    name: row.name,
    version: row.version,
    parameters: defaultParamsFromSchema(row.parameter_schema),
    enabled: true,
  });
  ElMessage.success('已配置进场景');
  emit('config-changed');
}

// ===== 测试 =====
function openTest(row: UserAlgorithm) {
  testTarget.value = row;
  testParams.value = {};
  testResult.value = null;
  testVisible.value = true;
}

function testInput(): Record<string, unknown> {
  if (testTarget.value && isPathCategory(testTarget.value.category)) {
    return buildPathInput(testStart, testDest);
  }
  return {};
}

async function runTest() {
  if (!props.scenarioId || !testTarget.value) return;
  testLoading.value = true;
  testResult.value = null;
  try {
    const res = await invokeAlgorithm(props.scenarioId, {
      category: testTarget.value.category,
      name: testTarget.value.name,
      version: testTarget.value.version,
      parameters: testParams.value,
      input: testInput(),
    });
    testResult.value = unwrapResponse<AlgorithmInvocationResult>(res.data);
  } catch {
    // 拦截器已提示
  } finally {
    testLoading.value = false;
  }
}

loadList();
</script>

<style scoped>
.mine {
  padding: 4px 0;
}
.mine__toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.mine__spacer {
  flex: 1;
}
.mine__name {
  color: #303133;
  font-weight: 500;
}
.mine__meta {
  color: #909399;
  font-size: 12px;
}
.mine__test-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.mine__test-title {
  font-weight: 600;
  color: #303133;
}
.mine__test-result {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.mine__test-duration {
  color: #909399;
  font-size: 13px;
}
.mine__raw {
  width: 100%;
  max-height: 240px;
  overflow: auto;
  font-size: 12px;
  background: #f5f7fa;
  padding: 8px;
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
