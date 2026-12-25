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
/**
 * 已被用户删除/清空的运行 id。
 * 两处会让删掉的记录自己长回来：进回放页时逐个 GET 刷新状态，响应回来时记录已被清空，
 * 于是这些"迟到"的响应又把它写回去；另一个标签页里同一条运行的内存副本也会整份覆盖 localStorage。
 * 这份名单用来挡住它们。用户显式用 run_id「打开」某条运行时不挡（见 addRun 的 revive）。
 */
const REMOVED_KEY = 'low-alt-sim:run-history-removed';
const MAX_RUNS = 100;
const MAX_REMOVED = 500;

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

function loadRemoved(): string[] {
  try {
    const raw = localStorage.getItem(REMOVED_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const useRunHistoryStore = defineStore('runHistory', () => {
  const runs = ref<SimulationRun[]>(loadFromStorage());
  const forgotten = ref<Set<string>>(new Set(loadRemoved()));

  /** 磁盘上最新的「已删除」名单：另一个标签页可能刚清空过，本页内存里不知道 */
  function blockedIds(): Set<string> {
    return new Set([...forgotten.value, ...loadRemoved()]);
  }

  function persist() {
    try {
      // 写盘前先剔掉已删除的：否则另一个标签页里那份旧内存列表（updateRun 也会触发写盘）
      // 会把已经清掉的记录整份覆盖回来
      const blocked = blockedIds();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(runs.value.filter((r) => !blocked.has(r.id))));
    } catch {
      // 忽略持久化失败（隐私模式 / 存储满等），不影响内存态
    }
  }

  function persistForgotten() {
    try {
      localStorage.setItem(REMOVED_KEY, JSON.stringify([...forgotten.value].slice(-MAX_REMOVED)));
    } catch {
      // 同上
    }
  }

  /**
   * 新增或更新一条运行记录（按 id 去重合并，新增的排在最前）。
   * opts.revive=true 表示这是用户显式要求打开的运行（回放页「打开」框），此时允许它重新进入历史。
   */
  function addRun(run: SimulationRun, opts?: { revive?: boolean }) {
    if (blockedIds().has(run.id)) {
      if (!opts?.revive) return; // 已被删除：迟到的刷新响应别把它带回来
      // 显式打开：把它从名单里彻底去掉（内存和磁盘两份都要），否则 persist() 又会把它过滤掉
      const remaining = new Set(loadRemoved());
      remaining.delete(run.id);
      forgotten.value = remaining;
      persistForgotten();
    }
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

  /** 移除单条运行记录（只删浏览器本地历史，后端运行数据不动） */
  function removeRun(id: string) {
    const idx = runs.value.findIndex((r) => r.id === id);
    if (idx >= 0) {
      runs.value.splice(idx, 1);
      persist();
    }
    if (!forgotten.value.has(id)) {
      forgotten.value.add(id);
      persistForgotten();
    }
  }

  /** 清空运行历史（同上：只清本地列表；想重新加回来用 run_id 在回放页「打开」即可） */
  function clearRuns() {
    for (const r of runs.value) forgotten.value.add(r.id);
    runs.value = [];
    persist();
    persistForgotten();
  }

  return { runs, addRun, updateRun, listRuns, removeRun, clearRuns };
});
