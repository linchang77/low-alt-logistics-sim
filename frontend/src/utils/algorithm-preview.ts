/**
 * 算法路线 / 结果在 Cesium 地图上的预览绘制工具
 *
 * 所有预览实体统一以 `algo-preview-` 为前缀，便于整体清理。
 */

import * as Cesium from 'cesium';
import type { GeoCoordinate } from '@/types/index';

const PREVIEW_PREFIX = 'algo-preview-';

/** 多路线默认配色（UAV 蓝 / UGV 绿 / 橙 / 红 / 灰） */
const ROUTE_COLORS = [
  Cesium.Color.fromCssColorString('#409EFF'),
  Cesium.Color.fromCssColorString('#67C23A'),
  Cesium.Color.fromCssColorString('#E6A23C'),
  Cesium.Color.fromCssColorString('#F56C6C'),
  Cesium.Color.fromCssColorString('#909399'),
];

export interface PreviewRoute {
  id: string;
  points: GeoCoordinate[];
  color?: Cesium.Color;
  dashed?: boolean;
}

/** 清空所有算法预览实体 */
export function clearPreview(viewer: Cesium.Viewer | null | undefined): void {
  if (!viewer || viewer.isDestroyed()) return;
  const toRemove: string[] = [];
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const id = viewer.entities.values[i].id as string;
    if (id.startsWith(PREVIEW_PREFIX)) toRemove.push(id);
  }
  viewer.entities.suspendEvents();
  try {
    for (const id of toRemove) viewer.entities.removeById(id);
  } finally {
    viewer.entities.resumeEvents();
  }
}

/** 绘制一条路线（折线 + 航点） */
export function drawRoute(
  viewer: Cesium.Viewer | null | undefined,
  points: GeoCoordinate[],
  opts: { id: string; color?: Cesium.Color; dashed?: boolean } = { id: 'route' },
): void {
  if (!viewer || viewer.isDestroyed() || !points || points.length === 0) return;
  const color = opts.color ?? ROUTE_COLORS[0];
  const positions = points.map((p) =>
    Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.altitude_m ?? 60),
  );

  viewer.entities.add({
    id: `${PREVIEW_PREFIX}line-${opts.id}`,
    polyline: {
      positions: new Cesium.ConstantProperty(positions),
      width: new Cesium.ConstantProperty(3),
      material: opts.dashed
        ? new Cesium.PolylineDashMaterialProperty({ color })
        : new Cesium.ColorMaterialProperty(color),
    },
  });

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    viewer.entities.add({
      id: `${PREVIEW_PREFIX}point-${opts.id}-${i}`,
      position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.altitude_m ?? 60),
      point: {
        pixelSize: new Cesium.ConstantProperty(6),
        color: new Cesium.ConstantProperty(color),
        outlineColor: new Cesium.ConstantProperty(Cesium.Color.WHITE),
        outlineWidth: new Cesium.ConstantProperty(1),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  }
}

/** 绘制多条路线，并让相机飞到路线范围 */
export function drawRoutes(viewer: Cesium.Viewer | null | undefined, routes: PreviewRoute[]): void {
  if (!viewer || viewer.isDestroyed()) return;
  clearPreview(viewer);

  viewer.entities.suspendEvents();
  try {
    routes.forEach((r, i) => {
      drawRoute(viewer, r.points, {
        id: r.id,
        color: r.color ?? ROUTE_COLORS[i % ROUTE_COLORS.length],
        dashed: r.dashed,
      });
    });
  } finally {
    viewer.entities.resumeEvents();
  }

  flyToRoutes(viewer, routes);
}

function flyToRoutes(viewer: Cesium.Viewer, routes: PreviewRoute[]): void {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let count = 0;

  for (const r of routes) {
    for (const p of r.points) {
      if (!p || p.lon == null || p.lat == null) continue;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      count++;
    }
  }
  if (count === 0) return;

  const centerLon = (minLon + maxLon) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  // 粗略换算：纬度 1° ≈ 111km，按最大跨度估算相机高度
  const spanDeg = Math.max(lonSpan, latSpan, 0.002);
  const height = Math.max(1500, spanDeg * 111_000 * 1.4);

  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(centerLon, centerLat, height),
    duration: 1.0,
  });
}
