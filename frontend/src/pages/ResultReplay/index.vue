<template>
  <div class="replay-page">
    <!-- 左侧：场景筛选 + 运行列表 -->
    <div class="run-sidebar">
      <div class="sidebar-head">
        <el-select v-model="scenarioFilter" placeholder="按场景筛选" size="small" clearable style="width:100%" @change="onFilterChange">
          <el-option v-for="s in scenarioList" :key="s.id" :label="s.name" :value="s.id" />
        </el-select>
        <el-button size="small" text type="primary" :loading="loadingRuns" @click="loadRuns">刷新</el-button>
      </div>
      <div class="run-id-bar">
        <el-input
          v-model="runIdInput"
          placeholder="输入 run_id 打开历史运行"
          size="small"
          clearable
          @keyup.enter="openRunById()"
        />
        <el-button size="small" type="primary" :loading="openingRun" @click="openRunById()">打开</el-button>
      </div>
      <div class="run-list">
        <div
          v-for="r in filteredRuns"
          :key="r.id"
          class="run-item"
          :class="{ active: r.id === selectedRunId }"
          @click="onSelectRun(r)"
        >
          <div class="run-item-top">
            <span class="run-name" :title="r.id">{{ displayName(r) }}</span>
            <el-tag :type="statusTagType(r.status)" size="small" effect="plain">{{ statusLabel(r.status) }}</el-tag>
          </div>
          <div class="run-item-sub">
            <span>{{ scenarioName(r.scenario_id) }}</span>
            <span>{{ formatDateTime(r.created_at) }}</span>
          </div>
        </div>
        <el-empty v-if="!loadingRuns && filteredRuns.length === 0" description="暂无运行记录" :image-size="60" />
      </div>
    </div>

    <!-- 右侧：内容区 -->
    <div class="content-area">
      <template v-if="selectedRunId">
        <el-tabs v-model="activeTab" class="replay-tabs">
          <el-tab-pane label="概览指标" name="overview">
            <AnalysisOverview :analysis="analysis" :loading="loadingAnalysis" :metrics="metrics" />
          </el-tab-pane>
          <el-tab-pane label="轨迹回放" name="replay">
            <ReplayPanel
              :run-id="selectedRunId"
              :scenario-id="selectedRun?.scenario_id ?? ''"
              :run="selectedRun"
              :seek-time="replaySeek"
            />
          </el-tab-pane>
          <el-tab-pane label="事件日志" name="events">
            <EventLogPanel
              :run-id="selectedRunId"
              :scenario-id="selectedRun?.scenario_id ?? ''"
              @seek="onSeekTime"
            />
          </el-tab-pane>
          <el-tab-pane label="运行对比" name="compare">
            <ComparePanel :runs="runs" :selected-run-id="selectedRunId" />
          </el-tab-pane>
          <el-tab-pane label="结果导出" name="export">
            <ExportPanel :run-id="selectedRunId" />
          </el-tab-pane>
        </el-tabs>
      </template>
      <el-empty v-else description="请选择左侧运行记录查看结果与回放" :image-size="80" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import { getScenarios, getRun, getRunAnalysis, getRunResult } from '@/api/index';
import { useRunHistoryStore } from '@stores/index';
import { unwrapResponse, unwrapPaginatedItems } from '@/utils/api';
import { formatDateTime } from '@/utils/format';
import AnalysisOverview from './components/AnalysisOverview.vue';
import ReplayPanel from './components/ReplayPanel.vue';
import EventLogPanel from './components/EventLogPanel.vue';
import ComparePanel from './components/ComparePanel.vue';
import ExportPanel from './components/ExportPanel.vue';
import type { ScenarioPackage, SimulationRun, RunAnalysis, SimulationResult, RunMetric } from '@/types/index';

const scenarioList = ref<ScenarioPackage[]>([]);
const scenarioFilter = ref('');
const runs = ref<SimulationRun[]>([]);
const loadingRuns = ref(false);
const runIdInput = ref('');
const openingRun = ref(false);

const runHistoryStore = useRunHistoryStore();
const route = useRoute();

const selectedRunId = ref('');
const selectedRun = ref<SimulationRun | null>(null);
const analysis = ref<RunAnalysis | null>(null);
const metrics = ref<RunMetric[]>([]);
const loadingAnalysis = ref(false);

const activeTab = ref('overview');
const replaySeek = ref<number | null>(null);

const scenarioNameMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {};
  for (const s of scenarioList.value) map[s.id] = s.name;
  return map;
});

const filteredRuns = computed(() => {
  if (!scenarioFilter.value) return runs.value;
  return runs.value.filter((r) => r.scenario_id === scenarioFilter.value);
});

function scenarioName(id: string): string {
  return scenarioNameMap.value[id] || id.slice(0, 8);
}

function displayName(r: SimulationRun): string {
  const cfg = r.config as Record<string, unknown> | undefined;
  const dn = cfg?.display_name;
  if (typeof dn === 'string' && dn) return dn;
  return `运行 ${r.id.slice(0, 8)}`;
}

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    created: '已创建', ready: '就绪', running: '运行中', paused: '已暂停',
    completed: '已完成', failed: '失败', cancelled: '已取消',
  };
  return map[status] || status;
}

function statusTagType(status: string): 'success' | 'info' | 'warning' | 'danger' | 'primary' {
  if (status === 'running') return 'success';
  if (status === 'paused') return 'warning';
  if (status === 'failed') return 'danger';
  if (status === 'completed') return 'info';
  return 'primary';
}

async function loadScenarios() {
  try {
    const res = await getScenarios({ page: 1, page_size: 100 });
    scenarioList.value = unwrapPaginatedItems<ScenarioPackage>(res.data);
  } catch {
    scenarioList.value = [];
  }
}

async function loadRuns() {
  loadingRuns.value = true;
  try {
    // 后端无「列出所有运行」的接口，运行 id 来源是本地历史（创建运行时写入）。
    runs.value = runHistoryStore.listRuns();
    // 逐个 GET 刷新最新状态，尽力而为，失败则保留本地快照。
    if (runs.value.length) {
      await Promise.all(
        runs.value.map(async (r) => {
          try {
            const res = await getRun(r.id);
            runHistoryStore.addRun(unwrapResponse<SimulationRun>(res.data));
          } catch {
            // 忽略单条刷新失败（如后端已清理该运行）
          }
        }),
      );
      runs.value = runHistoryStore.listRuns();
    }
  } finally {
    loadingRuns.value = false;
  }
}

/** 通过已知 run_id 直接查询服务器上的历史运行并打开回放 */
async function openRunById(raw?: string) {
  const id = (raw ?? runIdInput.value).trim();
  if (!id) {
    ElMessage.warning('请输入 run_id');
    return;
  }
  openingRun.value = true;
  try {
    const res = await getRun(id);
    const run = unwrapResponse<SimulationRun>(res.data);
    runHistoryStore.addRun(run);
    runs.value = runHistoryStore.listRuns();
    runIdInput.value = '';
    await onSelectRun(run);
  } catch {
    ElMessage.error('未找到该运行，请检查 run_id 是否正确');
  } finally {
    openingRun.value = false;
  }
}

function onFilterChange() {
  // 筛选变化后，若当前选中运行不在过滤结果中则清除选中
  if (selectedRunId.value && !filteredRuns.value.some((r) => r.id === selectedRunId.value)) {
    selectedRunId.value = '';
    selectedRun.value = null;
    analysis.value = null;
  }
}

async function onSelectRun(run: SimulationRun) {
  selectedRunId.value = run.id;
  selectedRun.value = run;
  analysis.value = null;
  metrics.value = [];
  loadingAnalysis.value = true;
  try {
    const [analysisRes, resultRes] = await Promise.all([
      getRunAnalysis(run.id),
      getRunResult(run.id).catch(() => null),
    ]);
    analysis.value = unwrapResponse<RunAnalysis>(analysisRes.data);
    if (resultRes) {
      metrics.value = unwrapResponse<SimulationResult>(resultRes.data).metrics ?? [];
    }
  } catch {
    analysis.value = null;
    metrics.value = [];
  } finally {
    loadingAnalysis.value = false;
  }
}

function onSeekTime(simulationTime: number) {
  replaySeek.value = simulationTime;
  activeTab.value = 'replay';
}

onMounted(() => {
  loadScenarios();
  loadRuns();
  // 支持通过 /result-replay?run_id=xxx 直接打开服务器上的历史运行
  const q = route.query.run_id;
  if (typeof q === 'string' && q.trim()) {
    openRunById(q.trim());
  }
});
</script>

<style scoped>
.replay-page{display:flex;height:100%;overflow:hidden}
.run-sidebar{width:280px;flex-shrink:0;display:flex;flex-direction:column;background:#f5f7fa;border-right:1px solid #e8e8e8}
.sidebar-head{display:flex;align-items:center;gap:6px;padding:10px;border-bottom:1px solid #e8e8e8}
.run-id-bar{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #e8e8e8}
.run-list{flex:1;overflow-y:auto;padding:6px}
.run-item{padding:8px 10px;margin-bottom:6px;background:#fff;border:1px solid #e8e8e8;border-radius:6px;cursor:pointer;transition:border-color .2s}
.run-item:hover{border-color:#c6e2ff}
.run-item.active{border-color:#409EFF;background:#ecf5ff}
.run-item-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.run-name{font-size:13px;font-weight:600;color:#303133;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.run-item-sub{display:flex;align-items:center;justify-content:space-between;margin-top:4px;font-size:11px;color:#909399}
.content-area{flex:1;min-width:0;overflow:auto;padding:12px}
.replay-tabs{height:100%}
</style>
