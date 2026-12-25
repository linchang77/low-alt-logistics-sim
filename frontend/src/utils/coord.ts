import type { GeoCoordinate } from '@/types/index';

/**
 * 默认场景中心：上海人民广场（WGS84）。
 *
 * 北京为禁飞区，本项目所有场景都落在上海，页面级默认中心一律引用这里，
 * 不要再各自写一份经纬度。
 */
export const DEFAULT_CENTER: GeoCoordinate = { lon: 121.4725, lat: 31.2325 };

const WGS84_A = 6378137.0; // 长半轴（m）
const WGS84_E2 = 0.00669437999014; // 第一偏心率平方

/**
 * WGS84 经纬度 → 局部 ENU 坐标（以参考点为原点）
 * @param point  - 目标点 WGS84 坐标
 * @param origin - ENU 原点 WGS84 坐标
 * @returns [E, N, U] 东/北/天方向距离（m）
 */
export function wgs84ToENU(
  point: GeoCoordinate,
  origin: GeoCoordinate,
): [number, number, number] {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const latRef = toRad(origin.lat);

  const sinLat = Math.sin(latRef);
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);

  const dLat = toRad(point.lat - origin.lat);
  const dLon = toRad(point.lon - origin.lon);
  const dAlt = (point.altitude_m || 0) - (origin.altitude_m || 0);

  const e = (N + (point.altitude_m || 0)) * Math.cos(latRef) * dLon;
  const n = (N + (point.altitude_m || 0)) * dLat;
  const u = dAlt;

  return [e, n, u];
}

/**
 * 两点间球面距离（Haversine 公式）
 * @returns 距离（米）
 */
export function haversineDistance(a: GeoCoordinate, b: GeoCoordinate): number {
  const R = 6371000; // 地球半径（m）
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const aVal =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLon * sinDLon;

  const c = 2 * Math.atan2(Math.sqrt(aVal), Math.sqrt(1 - aVal));

  return R * c;
}
