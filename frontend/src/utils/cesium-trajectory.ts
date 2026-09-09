/**
 * Cesium 轨迹线 & 航点可视化工具
 *
 * 提供轨迹点追加、降采样、Polyline 更新、任务航点渲染等能力。
 * 轨迹 Entity ID：trajectory-{vehicle_id}
 * 航点 Entity ID：waypoint-{taskId}-{index}、waypoint-target-{taskId}
 */

import * as Cesium from 'cesium';
import type { Vehicle, DeliveryTask, GeoCoordinate } from '@/types/index';
import { getRoadNetwork, findPathAlongRoads } from '@/utils/road-network';

// ===== 常量 =====

const MAX_TRAJECTORY_POINTS = 200;
const DOWNSAMPLE_RATIO = 0.5;
const TRAJECTORY_WIDTH = 2;
const WAYPOINT_PIXEL_SIZE = 6;
const TARGET_BLINK_PERIOD_MS = 800;

// ===== 轨迹线 =====

const trajectoryCache = new Map<string, Cesium.Cartesian3[]>();

/**
 * 追加一个轨迹点并更新 Polyline Entity。超过最大点数时自动降采样。
 */
export function appendTrajectoryPoint(
  viewer: Cesium.Viewer,
  vehicleId: string,
  position: GeoCoordinate,
  isUAV: boolean,
): void {
  let points = trajectoryCache.get(vehicleId) || [];

  // UGV 沿道路追加：从上一个轨迹点到新点之间插入道路路径点，使轨迹贴合道路
  let toAppend: Cesium.Cartesian3[] = [];
  if (!isUAV && points.length > 0) {
    const net = getRoadNetwork();
    if (net) {
      const prevCarto = Cesium.Cartographic.fromCartesian(points[points.length - 1]);
      const prevCoord: GeoCoordinate = {
        lon: Cesium.Math.toDegrees(prevCarto.longitude),
        lat: Cesium.Math.toDegrees(prevCarto.latitude),
        altitude_m: prevCarto.height,
      };
      const roadPath = findPathAlongRoads(net, prevCoord, position);
      if (roadPath && roadPath.length >= 2) {
        // 跳过首点（与上一个轨迹点重合），追加中间顶点与终点
        for (let i = 1; i < roadPath.length; i++) {
          const p = roadPath[i];
          toAppend.push(Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.altitude_m ?? 0));
        }
      }
    }
  }

  if (toAppend.length === 0) {
    toAppend = [
      Cesium.Cartesian3.fromDegrees(
        position.lon,
        position.lat,
        position.altitude_m ?? (isUAV ? 50 : 0),
      ),
    ];
  }

  points.push(...toAppend);

  // 降采样：点数超阈值时每隔 N 个点取 1 个
  if (points.length > MAX_TRAJECTORY_POINTS) {
    const keep = Math.floor(points.length * DOWNSAMPLE_RATIO);
    const step = Math.max(2, Math.floor(points.length / keep));
    const downsampled: Cesium.Cartesian3[] = [];
    for (let i = 0; i < points.length; i += step) {
      downsampled.push(points[i]);
    }
    const last = points[points.length - 1];
    if (downsampled[downsampled.length - 1] !== last) {
      downsampled.push(last);
    }
    points = downsampled;
  }

  trajectoryCache.set(vehicleId, points);
  upsertTrajectoryEntity(viewer, vehicleId, points, isUAV);
}

function upsertTrajectoryEntity(
  viewer: Cesium.Viewer,
  vehicleId: string,
  points: Cesium.Cartesian3[],
  isUAV: boolean,
): void {
  if (!_tv(viewer)) return;
  const entityId = `trajectory-${vehicleId}`;
  const color = isUAV ? Cesium.Color.DODGERBLUE : Cesium.Color.LIME;

  let entity = viewer.entities.getById(entityId);
  if (!entity) {
    const opts: Record<string, unknown> = {
      id: entityId,
      polyline: {
        positions: new Cesium.ConstantProperty(points),
        width: new Cesium.ConstantProperty(TRAJECTORY_WIDTH),
        clampToGround: false,
        // UAV 蓝色虚线 / UGV 绿色实线
        material: isUAV
          ? new Cesium.PolylineDashMaterialProperty({
              color,
              dashLength: new Cesium.ConstantProperty(16),
            })
          : new Cesium.ColorMaterialProperty(color),
      },
    };
    viewer.entities.add(opts as Cesium.Entity.ConstructorOptions);
  } else {
    (entity.polyline!.positions as Cesium.ConstantProperty).setValue(points);
  }
}

function _tv(viewer: Cesium.Viewer): boolean {
  return !viewer.isDestroyed() && !!viewer.entities;
}

export function clearTrajectory(viewer: Cesium.Viewer, vehicleId: string): void {
  if (!_tv(viewer)) return;
  trajectoryCache.delete(vehicleId);
  viewer.entities.removeById(`trajectory-${vehicleId}`);
}

export function clearAllTrajectories(viewer: Cesium.Viewer): void {
  if (!_tv(viewer)) return;
  trajectoryCache.clear();
  const toRemove: string[] = [];
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const id = viewer.entities.values[i].id as string;
    if (id.startsWith('trajectory-')) toRemove.push(id);
  }
  for (const id of toRemove) viewer.entities.removeById(id);
}

export function setTrajectoriesVisible(viewer: Cesium.Viewer, visible: boolean): void {
  if (!_tv(viewer)) return;
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const e = viewer.entities.values[i];
    if ((e.id as string).startsWith('trajectory-')) e.show = visible;
  }
}

// ===== 航点可视化 =====

export function renderTaskWaypoints(
  viewer: Cesium.Viewer,
  tasks: DeliveryTask[],
  _vehicles: Vehicle[],
): void {
  if (!_tv(viewer)) return;
  clearWaypoints(viewer);

  const active = tasks.filter((t) => t.status === 'in_progress' || t.status === 'pending');

  for (const task of active) {
    const props = (task.properties || {}) as Record<string, unknown>;
    const waypoints = props.waypoints as GeoCoordinate[] | undefined;
    const target = props.target as GeoCoordinate | undefined;

    if (!waypoints?.length) continue;

    // 剩余航点（灰色小圆点）
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      viewer.entities.add({
        id: `waypoint-${task.id}-${i}`,
        position: Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, wp.altitude_m ?? 0),
        point: {
          pixelSize: new Cesium.ConstantProperty(WAYPOINT_PIXEL_SIZE),
          color: new Cesium.ConstantProperty(Cesium.Color.GRAY.withAlpha(0.6)),
          outlineColor: new Cesium.ConstantProperty(Cesium.Color.WHITE),
          outlineWidth: new Cesium.ConstantProperty(1),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    }

    // 当前目标（闪烁金色圆点）
    if (target) {
      viewer.entities.add({
        id: `waypoint-target-${task.id}`,
        position: Cesium.Cartesian3.fromDegrees(target.lon, target.lat, target.altitude_m ?? 0),
        point: {
          pixelSize: new Cesium.ConstantProperty(10),
          color: new Cesium.CallbackProperty(() => {
            const phase = (performance.now() % TARGET_BLINK_PERIOD_MS) / TARGET_BLINK_PERIOD_MS;
            return phase < 0.5 ? Cesium.Color.GOLD : Cesium.Color.GOLD.withAlpha(0.2);
          }, false) as unknown as Cesium.Color,
          outlineColor: new Cesium.ConstantProperty(Cesium.Color.DARKGOLDENROD),
          outlineWidth: new Cesium.ConstantProperty(1),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    }

    // 航点间虚线连接
    const allPts = target ? [...waypoints, target] : waypoints;
    if (allPts.length >= 2) {
      viewer.entities.add({
        id: `waypoint-path-${task.id}`,
        polyline: {
          positions: new Cesium.ConstantProperty(
            allPts.map((p) =>
              Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.altitude_m ?? 0),
            ),
          ),
          material: new Cesium.PolylineDashMaterialProperty({
            color: Cesium.Color.GRAY.withAlpha(0.5),
          }),
          width: new Cesium.ConstantProperty(1),
        },
      });
    }
  }
}

export function clearWaypoints(viewer: Cesium.Viewer): void {
  if (!_tv(viewer)) return;
  const toRemove: string[] = [];
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const id = viewer.entities.values[i].id as string;
    if (id.startsWith('waypoint-')) toRemove.push(id);
  }
  for (const id of toRemove) viewer.entities.removeById(id);
}

export function setWaypointsVisible(viewer: Cesium.Viewer, visible: boolean): void {
  if (!_tv(viewer)) return;
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const e = viewer.entities.values[i];
    if ((e.id as string).startsWith('waypoint-')) e.show = visible;
  }
}

export function disposeAll(viewer: Cesium.Viewer): void {
  if (!_tv(viewer)) return;
  clearAllTrajectories(viewer);
  clearWaypoints(viewer);
}
