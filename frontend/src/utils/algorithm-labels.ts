/** 算法相关的中文标签、类别判定与共享常量 */
import type { UserAlgorithmCategory } from '@/types/index';
import { DEFAULT_CENTER } from '@/utils/coord';

/** 算法类别中文标签 */
export const CATEGORY_LABELS: Record<string, string> = {
  assignment: '任务分配',
  uav_path: 'UAV 路径规划',
  ugv_path: 'UGV 路径规划',
  coordination: '空地协同',
  safety: '安全检测',
  routing: '路由(兼容)',
};

/** 用户算法执行方式中文标签 */
export const EXECUTION_TYPE_LABELS: Record<string, string> = {
  python_source: 'Python 源码',
  container_image: 'Docker 镜像',
  http_service: '外部 HTTP',
};

/** 用户算法校验状态中文标签 */
export const USER_ALGORITHM_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  validating: '校验中',
  ready: '就绪',
  invalid: '校验失败',
};

/** 用户算法校验状态 tag 类型 */
export const USER_ALGORITHM_STATUS_TAG: Record<string, 'info' | 'warning' | 'success' | 'danger'> = {
  draft: 'info',
  validating: 'warning',
  ready: 'success',
  invalid: 'danger',
};

/** 诊断状态中文标签 */
export const DIAGNOSTIC_STATUS_LABELS: Record<string, string> = {
  succeeded: '成功',
  failed: '失败',
};

/** 诊断状态 tag 类型 */
export const DIAGNOSTIC_STATUS_TAG: Record<string, 'success' | 'danger'> = {
  succeeded: 'success',
  failed: 'danger',
};

/** 算法类别 tag 类型 */
export const CATEGORY_TAG: Record<string, 'primary' | 'success' | 'warning' | 'danger' | 'info'> = {
  assignment: 'primary',
  uav_path: 'success',
  ugv_path: 'warning',
  coordination: 'danger',
  safety: 'info',
  routing: 'info',
};

export type CategoryTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

/** 类别中文标签（未知类别原样返回） */
export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

/** 类别 tag 类型（未知类别回退 info） */
export function categoryTag(category: string): CategoryTagType {
  return CATEGORY_TAG[category] ?? 'info';
}

/** 是否为路径规划类别（需传起终点） */
export function isPathCategory(category: string): boolean {
  return category === 'uav_path' || category === 'ugv_path';
}

/** 算法执行槽位归一化：routing 与 uav_path 同属 UAV 路径槽，其余按 category 归槽 */
export function slotOf(category: string): string {
  return category === 'routing' ? 'uav_path' : category;
}

/** 五类用户算法选项（新建 / 过滤共用） */
export const CATEGORY_OPTIONS: Array<{ value: UserAlgorithmCategory; label: string }> = [
  { value: 'assignment', label: '任务分配' },
  { value: 'uav_path', label: 'UAV 路径规划' },
  { value: 'ugv_path', label: 'UGV 路径规划' },
  { value: 'coordination', label: '空地协同' },
  { value: 'safety', label: '安全检测' },
];

export interface LonLat {
  lon: number;
  lat: number;
}

/** 路径算法预览默认起终点（默认中心附近，相距约 500 m） */
export const DEFAULT_PATH_ENDPOINTS: { start: LonLat; destination: LonLat } = {
  start: { lon: DEFAULT_CENTER.lon, lat: DEFAULT_CENTER.lat },
  destination: { lon: DEFAULT_CENTER.lon + 0.0038, lat: DEFAULT_CENTER.lat + 0.0035 },
};

/** 构造路径算法调用所需的 input（只含 start/destination，其余由后端注入场景数据） */
export function buildPathInput(start: LonLat, destination: LonLat): Record<string, unknown> {
  return {
    start: { lon: start.lon, lat: start.lat },
    destination: { lon: destination.lon, lat: destination.lat },
  };
}
