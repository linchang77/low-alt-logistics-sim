/**
 * Cesium 车辆 Entity 工具函数
 *
 * 提供车辆 Entity 创建/更新/同步、状态样式、位置插值动画、冲突高亮等能力。
 * Entity ID 格式：vehicle-{vehicle_id}
 *
 * 配合 VehicleLayer.vue 使用，不直接操作 store。
 */

import * as Cesium from 'cesium';
import type { Vehicle, ConflictInfo, GeoCoordinate } from '@/types/index';
import { ICON_DATA_URIS } from '@/utils/cesium-icons';
import { computeLabelOffsets } from '@/utils/cesium-label-declutter';
import { getRoadNetwork, findPathAlongRoads } from '@/utils/road-network';

// ===== 常量 =====

export const UAV_COLOR = Cesium.Color.DODGERBLUE;
export const UGV_COLOR = Cesium.Color.LIME;
const UAV_PIXEL_SIZE = 12;
const UGV_PIXEL_SIZE = 14;
/** 标签堆叠时相邻两个标签的垂直间距（像素） */
const LABEL_STACK_SPACING_PX = 18;
/** 视为「同一位置」的水平距离阈值（米），小于此距离的车辆标签会垂直堆叠 */
const LABEL_CLUSTER_DIST_M = 30;
const CONFLICT_RING_RADIUS = 80;
const DEFAULT_INTERPOLATION_MS = 800;

export const STATUS_COLOR: Record<string, Cesium.Color> = {
  idle: Cesium.Color.GRAY,
  en_route: Cesium.Color.DODGERBLUE,
  delivering: Cesium.Color.GOLD,
  returning: Cesium.Color.PURPLE,
  charging: Cesium.Color.ORANGE,
  maintenance: Cesium.Color.DARKGRAY,
  fault: Cesium.Color.RED,
};

// ===== 工具函数 =====

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** 更新车辆标签的垂直像素偏移（用于堆叠错开） */
function applyLabelOffset(entity: Cesium.Entity, pixelSize: number, offsetY: number): void {
  if (!entity.label) return;
  const pixelOffset = entity.label.pixelOffset as Cesium.ConstantProperty | undefined;
  if (!pixelOffset) return;
  const y = -pixelSize - 10 + offsetY;
  // 值没变就别 setValue：每写一次 Cesium 都会把这个 label 标脏重绘。
  // 本函数每 tick 对每辆车调一次，而偏移绝大多数时候是不动的。
  const current = pixelOffset.getValue(Cesium.JulianDate.now()) as Cesium.Cartesian2 | undefined;
  if (current && current.x === 0 && current.y === y) return;
  pixelOffset.setValue(new Cesium.Cartesian2(0, y));
}

function _makeLabelOpts(text: string, pixelSize: number, extraOffsetY: number = 0): Record<string, unknown> {
  return {
    text: new Cesium.ConstantProperty(text),
    font: new Cesium.ConstantProperty('bold 16px "Microsoft YaHei", sans-serif'),
    fillColor: new Cesium.ConstantProperty(Cesium.Color.WHITE),
    outlineColor: new Cesium.ConstantProperty(Cesium.Color.BLACK),
    outlineWidth: new Cesium.ConstantProperty(4),
    style: new Cesium.ConstantProperty(Cesium.LabelStyle.FILL_AND_OUTLINE),
    verticalOrigin: new Cesium.ConstantProperty(Cesium.VerticalOrigin.BOTTOM),
    pixelOffset: new Cesium.ConstantProperty(new Cesium.Cartesian2(0, -pixelSize - 10 + extraOffsetY)),
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  };
}

// ===== Entity 创建 =====

/** 朝向箭头长度（米） */
const HEADING_ARROW_LENGTH = 25;

/**
 * 创建车辆主实体、地面投影实体和朝向指示器。
 * 主实体用于定位和交互，阴影实体（仅 UAV）用于地面投影 + 高度引线，
 * 朝向指示器显示飞行/行驶方向。
 */
export function createVehicleEntities(
  vehicle: Vehicle,
): { main: Cesium.Entity; shadow: Cesium.Entity; headingIndicator: Cesium.Entity } {
  const isUAV = vehicle.vehicle_type === 'uav';
  const baseColor = isUAV ? UAV_COLOR : UGV_COLOR;
  const pixelSize = isUAV ? UAV_PIXEL_SIZE : UGV_PIXEL_SIZE;
  const pos = vehicle.position;

  const altitude = pos?.altitude_m ?? (isUAV ? 50 : 0);
  const lon = pos?.lon ?? 0;
  const lat = pos?.lat ?? 0;
  const cartesian = Cesium.Cartesian3.fromDegrees(lon, lat, altitude);

  // 主实体：位置 + 图标 + 标签
  const iconUrl = isUAV ? ICON_DATA_URIS.uav : ICON_DATA_URIS.ugv;
  const mainOpts: Record<string, unknown> = {
    id: `vehicle-${vehicle.id}`,
    name: vehicle.name,
    position: new Cesium.ConstantPositionProperty(cartesian),
    billboard: {
      image: new Cesium.ConstantProperty(iconUrl),
      width: new Cesium.ConstantProperty(isUAV ? 44 : 48),
      height: new Cesium.ConstantProperty(isUAV ? 44 : 48),
      verticalOrigin: new Cesium.ConstantProperty(Cesium.VerticalOrigin.CENTER),
      horizontalOrigin: new Cesium.ConstantProperty(Cesium.HorizontalOrigin.CENTER),
      scaleByDistance: new Cesium.NearFarScalar(0.6, 1.3, 1000, 0.5),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: _makeLabelOpts(vehicle.name, pixelSize, 0),
  };
  const main = new Cesium.Entity(mainOpts as Cesium.Entity.ConstructorOptions);

  // 阴影实体（仅 UAV）
  const shadowOpts: Record<string, unknown> = { id: `vehicle-${vehicle.id}-shadow` };
  if (isUAV && pos) {
    const groundPos = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, 0);
    shadowOpts.position = new Cesium.ConstantPositionProperty(groundPos);
    shadowOpts.show = true;
    shadowOpts.ellipse = {
      semiMajorAxis: new Cesium.ConstantProperty(30),
      semiMinorAxis: new Cesium.ConstantProperty(30),
      height: new Cesium.ConstantProperty(0),
      material: new Cesium.ColorMaterialProperty(baseColor.withAlpha(0.2)),
      outline: new Cesium.ConstantProperty(false),
    };
    shadowOpts.polyline = {
      positions: new Cesium.ConstantProperty([groundPos, cartesian]),
      material: new Cesium.ColorMaterialProperty(baseColor.withAlpha(0.35)),
      width: new Cesium.ConstantProperty(1),
    };
  } else {
    shadowOpts.show = false;
  }
  const shadow = new Cesium.Entity(shadowOpts as Cesium.Entity.ConstructorOptions);

  // 朝向指示器：从车辆位置沿 heading 方向延伸的短箭头线
  const headingOpts: Record<string, unknown> = {
    id: `vehicle-${vehicle.id}-heading`,
    show: false, // 初始无朝向，隐藏
    polyline: {
      positions: new Cesium.ConstantProperty([cartesian, cartesian]),
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.GOLD.withAlpha(0.85),
        dashLength: new Cesium.ConstantProperty(8),
      }),
      width: new Cesium.ConstantProperty(4),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  };
  const headingIndicator = new Cesium.Entity(headingOpts as Cesium.Entity.ConstructorOptions);

  return { main, shadow, headingIndicator };
}

// ===== 朝向指示器更新 =====

/**
 * 更新朝向指示器：在 vehicle 位置沿 heading 方向延展 HEADING_ARROW_LENGTH 米。
 * @param heading 角度（度），0=北，90=东
 */
export function updateHeadingIndicator(
  indicator: Cesium.Entity,
  vehiclePosition: Cesium.Cartesian3,
  heading: number,
  isUAV: boolean,
): void {
  const alt = Cesium.Cartographic.fromCartesian(vehiclePosition).height;
  // 将 heading（度）转为 ENU 偏移
  const rad = Cesium.Math.toRadians(heading);
  // North-East: 北 = cos, 东 = sin
  const dNorth = Math.cos(rad) * HEADING_ARROW_LENGTH;
  const dEast = Math.sin(rad) * HEADING_ARROW_LENGTH;
  // 计算偏移后的位置（WGS84）
  const carto = Cesium.Cartographic.fromCartesian(vehiclePosition);
  const tipLon = Cesium.Math.toDegrees(carto.longitude)
    + (dEast / (111320 * Math.cos(carto.latitude)));
  const tipLat = Cesium.Math.toDegrees(carto.latitude)
    + (dNorth / 111320);
  const tip = Cesium.Cartesian3.fromDegrees(tipLon, tipLat, isUAV ? alt : 0);

  indicator.show = true;
  (indicator.polyline!.positions as Cesium.ConstantProperty).setValue([vehiclePosition, tip]);
}

// ===== 位置更新 =====

export function updateVehicleWithShadow(
  main: Cesium.Entity,
  shadow: Cesium.Entity,
  newPosition: GeoCoordinate,
  isUAV: boolean,
): void {
  const altitude = newPosition.altitude_m ?? (isUAV ? 50 : 0);
  const cartesian = Cesium.Cartesian3.fromDegrees(newPosition.lon, newPosition.lat, altitude);
  (main.position as Cesium.ConstantPositionProperty).setValue(cartesian);

  if (isUAV && shadow) {
    const groundPos = Cesium.Cartesian3.fromDegrees(newPosition.lon, newPosition.lat, 0);
    (shadow.position as Cesium.ConstantPositionProperty).setValue(groundPos);
    if (shadow.polyline) {
      (shadow.polyline.positions as Cesium.ConstantProperty).setValue([groundPos, cartesian]);
    }
  }
}

// ===== 动画插值 =====

const activeAnimations = new Map<string, number>();

/** 沿折线路径按总进度 t（0~1）插值，返回当前位置（按弧长比例） */
function interpolateAlongPath(path: Cesium.Cartesian3[], t: number): Cesium.Cartesian3 {
  if (path.length === 1) return path[0].clone();
  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const len = Cesium.Cartesian3.distance(path[i], path[i + 1]);
    segLens.push(len);
    total += len;
  }
  if (total === 0) return path[0].clone();
  let target = t * total;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i]) {
      const local = segLens[i] === 0 ? 0 : target / segLens[i];
      return Cesium.Cartesian3.lerp(path[i], path[i + 1], local, new Cesium.Cartesian3());
    }
    target -= segLens[i];
  }
  return path[path.length - 1].clone();
}

export function animateVehiclePosition(
  entity: Cesium.Entity,
  shadow: Cesium.Entity | null,
  fromPos: GeoCoordinate,
  toPos: GeoCoordinate,
  isUAV: boolean,
  durationMs: number = DEFAULT_INTERPOLATION_MS,
): void {
  const entityId = entity.id as string;

  const prevId = activeAnimations.get(entityId);
  if (prevId !== undefined) cancelAnimationFrame(prevId);

  const fromAlt = fromPos.altitude_m ?? (isUAV ? 50 : 0);
  const toAlt = toPos.altitude_m ?? (isUAV ? 50 : 0);
  const fromCart = Cesium.Cartesian3.fromDegrees(fromPos.lon, fromPos.lat, fromAlt);
  const toCart = Cesium.Cartesian3.fromDegrees(toPos.lon, toPos.lat, toAlt);

  // UGV 沿道路插值：优先取道路路径，否则直线
  let path: Cesium.Cartesian3[] | null = null;
  if (!isUAV) {
    const net = getRoadNetwork();
    if (net) {
      const roadPath = findPathAlongRoads(net, fromPos, toPos);
      if (roadPath && roadPath.length >= 2) {
        path = roadPath.map((p) =>
          Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.altitude_m ?? 0),
        );
      }
    }
  }

  const startTime = performance.now();

  function step() {
    const elapsed = performance.now() - startTime;
    const t = Math.min(elapsed / durationMs, 1);
    const eased = easeInOutCubic(t);

    const current = path
      ? interpolateAlongPath(path, eased)
      : Cesium.Cartesian3.lerp(fromCart, toCart, eased, new Cesium.Cartesian3());
    (entity.position as Cesium.ConstantPositionProperty).setValue(current);

    if (shadow && isUAV) {
      const groundFrom = Cesium.Cartesian3.fromDegrees(fromPos.lon, fromPos.lat, 0);
      const groundTo = Cesium.Cartesian3.fromDegrees(toPos.lon, toPos.lat, 0);
      const groundLerp = Cesium.Cartesian3.lerp(groundFrom, groundTo, eased, new Cesium.Cartesian3());
      (shadow.position as Cesium.ConstantPositionProperty).setValue(groundLerp);
      if (shadow.polyline) {
        (shadow.polyline.positions as Cesium.ConstantProperty).setValue([groundLerp, current]);
      }
    }

    if (t < 1) {
      activeAnimations.set(entityId, requestAnimationFrame(step));
    } else {
      activeAnimations.delete(entityId);
    }
  }

  activeAnimations.set(entityId, requestAnimationFrame(step));
}

export function cancelAnimation(entityId: string): void {
  const id = activeAnimations.get(entityId);
  if (id !== undefined) {
    cancelAnimationFrame(id);
    activeAnimations.delete(entityId);
  }
}

export function cancelAllAnimations(): void {
  activeAnimations.forEach((id) => cancelAnimationFrame(id));
  activeAnimations.clear();
}

// ===== 样式控制 =====

/**
 * 设置车辆图标的状态配色。
 *
 * 本函数每 tick 对每辆车调用一次，所以只在值真的变了时才写属性 ——
 * 无脑重写会让 Cesium 持续认定这些 billboard 刚被改过，逐帧重绘。
 */
export function setVehicleStatusStyle(entity: Cesium.Entity, status: string): void {
  const billboard = entity.billboard;
  if (!billboard) return;
  const time = Cesium.JulianDate.now();
  const color = STATUS_COLOR[status] || Cesium.Color.GRAY;

  if (status === 'fault') {
    // 故障闪烁必须逐帧变，只能是非恒定属性；但也只建一次 ——
    // 每 tick 换一个新的 CallbackProperty 等于让这个图标永远处于「刚改过」状态。
    if (!(billboard.color instanceof Cesium.CallbackProperty)) {
      billboard.color = new Cesium.CallbackProperty(() => {
        const flash = Math.sin(performance.now() * 0.01) > 0;
        return flash ? Cesium.Color.RED : Cesium.Color.RED.withAlpha(0.3);
      }, false);
    }
  } else {
    const next = color.withAlpha(0.9);
    if (billboard.color instanceof Cesium.ConstantProperty) {
      const current = billboard.color.getValue(time) as Cesium.Color | undefined;
      if (!current || !Cesium.Color.equals(current, next)) billboard.color.setValue(next);
    } else {
      // 上一状态可能是故障的 CallbackProperty，必须整个换掉
      billboard.color = new Cesium.ConstantProperty(next);
    }
  }

  const scale = status === 'delivering' ? 1.3 : 1.0;
  if (billboard.scale instanceof Cesium.ConstantProperty) {
    if (billboard.scale.getValue(time) !== scale) billboard.scale.setValue(scale);
  } else {
    billboard.scale = new Cesium.ConstantProperty(scale);
  }
}

export function updateVehicleLabel(entity: Cesium.Entity, name: string, _batteryPercent: number): void {
  const text = entity.label?.text as Cesium.ConstantProperty | undefined;
  if (!text) return;
  // 车名基本不变，重复写同样会把 label 标脏重绘（本函数每 tick 每辆车一次）
  if (text.getValue(Cesium.JulianDate.now()) === name) return;
  text.setValue(name);
}

export function computeHeading(from: GeoCoordinate, to: GeoCoordinate): number {
  const dLon = ((to.lon - from.lon) * Math.PI) / 180;
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// ===== 冲突高亮 =====

const conflictRings = new Map<string, Cesium.Entity>();

export function highlightConflictingVehicles(
  viewer: Cesium.Viewer,
  conflicts: ConflictInfo[],
  vehicleEntityMap: Map<string, Cesium.Entity>,
): void {
  clearConflictHighlighting(viewer);

  const conflictIds = new Set<string>();
  for (const c of conflicts) {
    for (const vid of c.vehicle_ids) conflictIds.add(vid);
  }

  for (const vid of conflictIds) {
    const entity = vehicleEntityMap.get(vid);
    if (!entity?.position) continue;
    const pos = entity.position.getValue(Cesium.JulianDate.now());
    if (!pos) continue;

    const ringOpts: Record<string, unknown> = {
      id: `conflict-ring-${vid}`,
      position: new Cesium.ConstantPositionProperty(pos),
      ellipse: {
        semiMajorAxis: new Cesium.ConstantProperty(CONFLICT_RING_RADIUS),
        semiMinorAxis: new Cesium.ConstantProperty(CONFLICT_RING_RADIUS),
        height: new Cesium.ConstantProperty(0),
        material: new Cesium.ColorMaterialProperty(Cesium.Color.RED.withAlpha(0.3)),
        outline: new Cesium.ConstantProperty(true),
        outlineColor: new Cesium.ConstantProperty(Cesium.Color.RED),
        outlineWidth: new Cesium.ConstantProperty(2),
      },
    };
    const ring = viewer.entities.add(ringOpts as Cesium.Entity.ConstructorOptions);
    conflictRings.set(vid, ring);
  }

  for (const c of conflicts) {
    if (c.vehicle_ids.length < 2) continue;
    const e1 = vehicleEntityMap.get(c.vehicle_ids[0]);
    const e2 = vehicleEntityMap.get(c.vehicle_ids[1]);
    if (!e1?.position || !e2?.position) continue;
    const p1 = e1.position.getValue(Cesium.JulianDate.now());
    const p2 = e2.position.getValue(Cesium.JulianDate.now());
    if (!p1 || !p2) continue;

    viewer.entities.add({
      id: `conflict-line-${c.vehicle_ids.join('-')}`,
      polyline: {
        positions: new Cesium.ConstantProperty([p1, p2]),
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.RED,
        }),
        width: new Cesium.ConstantProperty(2),
      },
    });
  }
}

function _viewerValid(viewer: Cesium.Viewer): boolean {
  return !viewer.isDestroyed() && !!viewer.entities;
}

export function clearConflictHighlighting(viewer: Cesium.Viewer): void {
  if (!_viewerValid(viewer)) return;
  const toRemove: string[] = [];
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const id = viewer.entities.values[i].id as string;
    if (id.startsWith('conflict-ring-') || id.startsWith('conflict-line-')) {
      toRemove.push(id);
    }
  }
  for (const id of toRemove) viewer.entities.removeById(id);
  conflictRings.clear();
}

// ===== 批量同步 =====

export type VehicleEntityEntry = {
  main: Cesium.Entity;
  shadow: Cesium.Entity;
  headingIndicator: Cesium.Entity;
  lastPos: GeoCoordinate | null;
  heading: number | null;
};

export function syncVehicleEntities(
  viewer: Cesium.Viewer,
  vehicles: Vehicle[],
  existingMap: Map<string, VehicleEntityEntry>,
): Map<string, VehicleEntityEntry> {
  if (!_viewerValid(viewer)) return existingMap;
  const newMap = new Map<string, VehicleEntityEntry>();
  const currentIds = new Set(vehicles.map((v) => v.id));
  // 按位置聚类计算标签偏移，避免同位置/同航线车辆标签重叠
  const labelOffsets = computeLabelOffsets(
    vehicles
      .filter((v) => v.position)
      .map((v) => ({ id: v.id, lon: v.position!.lon, lat: v.position!.lat })),
    LABEL_CLUSTER_DIST_M,
    LABEL_STACK_SPACING_PX,
  );

  for (const vehicle of vehicles) {
    const existing = existingMap.get(vehicle.id);
    const isUAV = vehicle.vehicle_type === 'uav';
    const pixelSize = isUAV ? UAV_PIXEL_SIZE : UGV_PIXEL_SIZE;

    if (existing) {
      const { main, shadow, headingIndicator, lastPos, heading: prevHeading } = existing;
      setVehicleStatusStyle(main, vehicle.status);
      updateVehicleLabel(main, vehicle.name, vehicle.battery_percent);
      applyLabelOffset(main, pixelSize, labelOffsets.get(vehicle.id) ?? 0);

      if (vehicle.position) {
        const newPos = vehicle.position;
        const moved =
          !lastPos ||
          lastPos.lon !== newPos.lon ||
          lastPos.lat !== newPos.lat ||
          lastPos.altitude_m !== newPos.altitude_m;

        if (moved && lastPos) {
          animateVehiclePosition(main, shadow, lastPos, newPos, isUAV);
        } else if (!lastPos) {
          updateVehicleWithShadow(main, shadow, newPos, isUAV);
        }

        // 计算并更新朝向
        let heading = prevHeading;
        if (moved && lastPos) {
          heading = computeHeading(lastPos, newPos);
          const posCart = Cesium.Cartesian3.fromDegrees(
            newPos.lon, newPos.lat, newPos.altitude_m ?? (isUAV ? 50 : 0),
          );
          updateHeadingIndicator(headingIndicator, posCart, heading, isUAV);
        } else if (!heading) {
          // 还没有朝向，隐藏指示器
          headingIndicator.show = false;
          heading = null;
        }

        newMap.set(vehicle.id, {
          main, shadow, headingIndicator,
          lastPos: { ...newPos },
          heading,
        });
      } else {
        headingIndicator.show = false;
        newMap.set(vehicle.id, {
          main, shadow, headingIndicator,
          lastPos,
          heading: prevHeading,
        });
      }
    } else {
      const { main, shadow, headingIndicator } = createVehicleEntities(vehicle);
      setVehicleStatusStyle(main, vehicle.status);
      applyLabelOffset(main, pixelSize, labelOffsets.get(vehicle.id) ?? 0);
      viewer.entities.add(main);
      viewer.entities.add(shadow);
      viewer.entities.add(headingIndicator);
      newMap.set(vehicle.id, {
        main,
        shadow,
        headingIndicator,
        lastPos: vehicle.position ? { ...vehicle.position } : null,
        heading: null,
      });
    }
  }

  for (const [id, { main, shadow, headingIndicator }] of existingMap) {
    if (!currentIds.has(id)) {
      cancelAnimation(`vehicle-${id}`);
      viewer.entities.remove(main);
      viewer.entities.remove(shadow);
      viewer.entities.remove(headingIndicator);
    }
  }

  return newMap;
}

export function removeAllVehicleEntities(viewer: Cesium.Viewer): void {
  if (!_viewerValid(viewer)) return;
  cancelAllAnimations();
  clearConflictHighlighting(viewer);
  const toRemove: string[] = [];
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const id = viewer.entities.values[i].id as string;
    if (id.startsWith('vehicle-')) toRemove.push(id);
  }
  for (const id of toRemove) viewer.entities.removeById(id);
}
