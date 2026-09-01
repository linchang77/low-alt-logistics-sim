import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { SimulationRun } from '@/types/index';

/**
 * 运行历史记录（本地持久化）。
 *
 * 后端未提供「列出所有仿真运行」的接口（只有 POST /scenarios/{id}/simulation-runs 创建、
 * GET /simulation-runs/{id} 查询单条）。因此前端在创建运行成功时，把运行快照写入本地，
 * 供「结果回放」页面展示运行列表。状态可在进入回放页时按 id 逐个 GET 刷新。
 */
const STORAGE_KEY = 'low-alt-sim:run-history';
const MAX_RUNS = 100;

function loadFromStorage(): SimulationRun[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SimulationRun[]) : [];
  } catch {
    return [];
  }
}

export const useRunHistoryStore = defineStore('runHistory', () => {
  const runs = ref<SimulationRun[]>(loadFromStorage());

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(runs.value));
    } catch {
      // 忽略持久化失败（隐私模式 / 存储满等），不影响内存态
    }
  }

  /** 新增或更新一条运行记录（按 id 去重合并，新增的排在最前） */
  function addRun(run: SimulationRun) {
    const idx = runs.value.findIndex((r) => r.id === run.id);
    if (idx >= 0) {
      runs.value[idx] = { ...runs.value[idx], ...run };
    } else {
      runs.value.unshift(run);
    }
    if (runs.value.length > MAX_RUNS) {
      runs.value = runs.value.slice(0, MAX_RUNS);
    }
    persist();
  }

  /** 更新单条运行的部分字段（不影响排序） */
  function updateRun(id: string, patch: Partial<SimulationRun>) {
    const idx = runs.value.findIndex((r) => r.id === id);
    if (idx >= 0) {
      runs.value[idx] = { ...runs.value[idx], ...patch };
      persist();
    }
  }

  /** 返回按创建时间倒序排列的运行列表 */
  function listRuns(): SimulationRun[] {
    return [...runs.value].sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return tb - ta;
    });
  }

  return { runs, addRun, updateRun, listRuns };
});
