/**
 * 格式化仿真时间（秒 → HH:MM:SS）
 */
export function formatSimulationTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

/**
 * 格式化距离
 */
export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters.toFixed(0)} m`;
}

/**
 * 格式化时长
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(0)}s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)}min`;
  return `${(seconds / 3600).toFixed(1)}h`;
}

/**
 * 格式化百分比
 */
export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

/**
 * 格式化速度（m/s，慢速时自动降级为 km/h）
 */
export function formatSpeed(mps: number): string {
  if (!Number.isFinite(mps) || mps <= 0) return '—';
  if (mps >= 1) return `${mps.toFixed(1)} m/s`;
  return `${(mps * 3.6).toFixed(1)} km/h`;
}

/**
 * 格式化日期时间（ISO 字符串 → 本地时间，空值返回占位符）
 */
export function formatDateTime(iso: string): string {
  return iso ? new Date(iso).toLocaleString() : '—';
}

/**
 * 按指标名称求和（逐 tick 记录的指标展示整次运行总数时使用）
 */
export function sumMetric(
  metrics: Array<{ name: string; value: number }>,
  name: string,
): number {
  return metrics.filter((item) => item.name === name).reduce((total, item) => total + item.value, 0);
}
