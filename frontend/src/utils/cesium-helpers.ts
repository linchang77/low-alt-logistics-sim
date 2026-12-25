/**
 * Cesium 地图操作工具函数
 *
 * 提供 Entity 创建/更新/删除、图层控制、坐标转换等底层能力，
 * 所有地图编辑操作都依赖此模块。
 *
 * Entity ID 命名规范：
 *   warehouse-{uuid}   | cust-{uuid}       | landing-{uuid}
 *   rendezvous-{uuid}  | nofly-{uuid}      | heightlimit-{uuid}
 *   building-{uuid}    | road-{uuid}       | corridor-{uuid}
 *   airspace-{uuid}    | disturbance-{uuid}
 *
 * 通过 ID 前缀匹配即可批量控制图层显隐。
 */

import * as Cesium from 'cesium';
import type { GeoCoordinate } from '@/types/index';
import type { MapObject, ObjectsLayerData } from '@/types/index';
import { DEFAULT_CENTER, haversineDistance } from '@/utils/coord';
import { getIconForLayer } from '@/utils/cesium-icons';
import { computeLabelOffsets } from '@/utils/cesium-label-declutter';

// ===== 图层颜色常量 =====

/** 图层默认颜色 */
export const LAYER_COLORS = {
  warehouse: Cesium.Color.ROYALBLUE,
  customer: Cesium.Color.LIME,
  landing_point: Cesium.Color.GOLD,
  rendezvous: Cesium.Color.PLUM,
  no_fly_zone: Cesium.Color.RED.withAlpha(0.25),
  no_fly_zone_outline: Cesium.Color.RED,
  height_zone: Cesium.Color.YELLOW.withAlpha(0.2),
  height_zone_outline: Cesium.Color.YELLOW,
  road: Cesium.Color.DIMGRAY,
  building: Cesium.Color.fromCssColorString('#94a3b8').withAlpha(0.45),
  building_outline: Cesium.Color.fromCssColorString('#475569'),
  corridor: Cesium.Color.CYAN.withAlpha(0.4),
  corridor_outline: Cesium.Color.CYAN,
  airspace_layer: Cesium.Color.DODGERBLUE.withAlpha(0.15),
  airspace_layer_outline: Cesium.Color.DODGERBLUE,
  disturbance_zone: Cesium.Color.ORANGERED.withAlpha(0.3),
  disturbance_zone_outline: Cesium.Color.ORANGERED,
  trajectory_uav: Cesium.Color.DODGERBLUE,
  trajectory_ugv: Cesium.Color.LIME,
} as const;

/** 点对象默认像素大小 */
const DEFAULT_POINT_SIZE = 10;
/** 高亮时像素放大倍数 */
const HIGHLIGHT_SCALE = 1.6;
/** 多边形默认边框宽度 */
const DEFAULT_OUTLINE_WIDTH = 2;
/** 轨迹默认线宽 */
const DEFAULT_POLYLINE_WIDTH = 2;
/** 标签堆叠时相邻两个标签的垂直间距（像素），与车辆标签保持一致 */
const LABEL_STACK_SPACING_PX = 18;
/** 视为「同一位置」的水平距离阈值（米），小于此距离的对象标签会垂直堆叠 */
const LABEL_CLUSTER_DIST_M = 30;
/** 每公里观察跨度对应的相机高度（米） */
const ALTITUDE_PER_SPAN_KM = 1200;
/** 相机最低俯视高度（米），避免范围很小时贴到地面 */
const MIN_VIEW_ALTITUDE_M = 1500;

/**
 * 默认观察跨度（km）：模板内置的 `map_range_km`。
 * 也是「地图编辑」页首次进入（还没加载场景）时的高度基准。
 */
export const DEFAULT_SPAN_KM = 8;

/**
 * 由观察跨度（km）估算相机高度（米）。
 *
 * 「模板生成」和「地图编辑」两个页面共用同一套系数，保证两处镜头观感一致。
 * spanKm 无效（NaN / ≤0）时退回 fallbackSpanKm。
 */
export function altitudeForSpanKm(spanKm: number, fallbackSpanKm = DEFAULT_SPAN_KM): number {
  const km = Number.isFinite(spanKm) && spanKm > 0 ? spanKm : fallbackSpanKm;
  return Math.max(MIN_VIEW_ALTITUDE_M, km * ALTITUDE_PER_SPAN_KM);
}

// ===== 内部工具 =====

/** GeoCoordinate → Cesium Cartesian3（WGS84 地表） */
function toCartesian3(coord: GeoCoordinate): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(coord.lon, coord.lat, coord.altitude_m ?? 0);
}

/** Cesium Cartographic → GeoCoordinate */
function fromCartographic(cartographic: Cesium.Cartographic): GeoCoordinate {
  return {
    lon: Cesium.Math.toDegrees(cartographic.longitude),
    lat: Cesium.Math.toDegrees(cartographic.latitude),
    altitude_m: cartographic.height,
  };
}

// ===== Entity 创建 =====

export interface PointEntityOptions {
  id: string;
  position: GeoCoordinate;
  color?: Cesium.Color;
  pixelSize?: number;
  label?: string;
  /** 是否显示高度引线 */
  showHeightReference?: boolean;
  /** 图标 Data URI（提供后使用 billboard 替代 point） */
  iconUrl?: string;
  /** 标签额外垂直偏移（像素），用于堆叠错开同位置标签 */
  labelOffsetY?: number;
}

/**
 * 创建点 Entity（仓库、客户点、起降点、汇合点等）。
 * 提供 iconUrl 时使用 billboard 图标，否则使用 point 圆点。
 */
export function createPointEntity(
  viewer: Cesium.Viewer,
  options: PointEntityOptions,
): Cesium.Entity {
  const {
    id,
    position,
    color = Cesium.Color.ROYALBLUE,
    pixelSize = DEFAULT_POINT_SIZE,
    label,
    showHeightReference = false,
    iconUrl,
    labelOffsetY = 0,
  } = options;

  const entityOpts: Record<string, unknown> = {
    id,
    name: label || undefined,
    position: toCartesian3(position),
  };

  // 有图标时使用 billboard，否则用 point
  if (iconUrl) {
    entityOpts.billboard = {
      image: new Cesium.ConstantProperty(iconUrl),
      width: new Cesium.ConstantProperty(42),
      height: new Cesium.ConstantProperty(42),
      verticalOrigin: new Cesium.ConstantProperty(Cesium.VerticalOrigin.CENTER),
      horizontalOrigin: new Cesium.ConstantProperty(Cesium.HorizontalOrigin.CENTER),
      scaleByDistance: new Cesium.NearFarScalar(1.0, 1.5, 500, 0.5),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    };
  } else {
    entityOpts.point = {
      pixelSize,
      color,
      outlineColor: Cesium.Color.WHITE,
      outlineWidth: 1,
      heightReference: showHeightReference
        ? Cesium.HeightReference.RELATIVE_TO_GROUND
        : Cesium.HeightReference.NONE,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    };
  }

  // 标签仍在图标上方
  entityOpts.label = label
    ? {
        text: label,
        font: 'bold 16px "Microsoft YaHei", sans-serif',
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 4,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, (iconUrl ? -40 : -(pixelSize + 10)) + labelOffsetY),
        scaleByDistance: new Cesium.NearFarScalar(500, 1.0, 20000, 0.8),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      }
    : undefined;

  const entity = viewer.entities.add(entityOpts as Cesium.Entity.ConstructorOptions);
  return entity;
}

export interface PolygonEntityOptions {
  id: string;
  positions: GeoCoordinate[];
  fillColor?: Cesium.Color;
  outlineColor?: Cesium.Color;
  fillAlpha?: number;
  outlineWidth?: number;
  /** 贴地模式 */
  clampToGround?: boolean;
  /** 对象名称（写入 entity.name，用于保存与属性面板显示） */
  name?: string;
}

/**
 * 创建多边形 Entity（禁飞区、限高区、建筑底面、空域层级等）
 */
export function createPolygonEntity(
  viewer: Cesium.Viewer,
  options: PolygonEntityOptions,
): Cesium.Entity {
  const {
    id,
    positions,
    fillColor = Cesium.Color.RED.withAlpha(0.25),
    outlineColor = Cesium.Color.RED,
    outlineWidth = DEFAULT_OUTLINE_WIDTH,
    clampToGround = false,
    name,
  } = options;

  const hierarchy = new Cesium.PolygonHierarchy(positions.map(toCartesian3));

  const entity = viewer.entities.add({
    id,
    name,
    polygon: {
      hierarchy,
      material: fillColor,
      outline: true,
      outlineColor,
      outlineWidth,
      heightReference: clampToGround
        ? Cesium.HeightReference.CLAMP_TO_GROUND
        : Cesium.HeightReference.NONE,
    },
  });

  return entity;
}

export interface PolylineEntityOptions {
  id: string;
  positions: GeoCoordinate[];
  color?: Cesium.Color;
  width?: number;
  /** 贴地模式 */
  clampToGround?: boolean;
  /** 虚线 */
  dashed?: boolean;
}

/**
 * 创建折线 Entity（道路、航路/航廊、轨迹线等）
 */
export function createPolylineEntity(
  viewer: Cesium.Viewer,
  options: PolylineEntityOptions,
): Cesium.Entity {
  const {
    id,
    positions,
    color = Cesium.Color.DODGERBLUE,
    width = DEFAULT_POLYLINE_WIDTH,
    clampToGround = false,
    dashed = false,
  } = options;

  let material: Cesium.MaterialProperty = new Cesium.ColorMaterialProperty(color);
  if (dashed) {
    material = new Cesium.PolylineDashMaterialProperty({ color });
  }

  const entity = viewer.entities.add({
    id,
    polyline: {
      positions: positions.map(toCartesian3),
      material,
      width,
      clampToGround,
    },
  });

  return entity;
}

// ===== Entity 更新 =====

/**
 * 更新点 Entity 的位置
 */
export function updateEntityPosition(entity: Cesium.Entity, newPos: GeoCoordinate): void {
  if (!entity.position) return;
  (entity.position as Cesium.ConstantPositionProperty).setValue(toCartesian3(newPos));
}

/**
 * 更新多边形 Entity 的顶点
 */
export function updatePolygonVertices(
  entity: Cesium.Entity,
  positions: GeoCoordinate[],
): void {
  if (!entity.polygon?.hierarchy) return;
  const hierarchy = new Cesium.PolygonHierarchy(positions.map(toCartesian3));
  (entity.polygon.hierarchy as Cesium.ConstantProperty).setValue(hierarchy);
}

/**
 * 更新折线 Entity 的节点
 */
export function updatePolylineVertices(
  entity: Cesium.Entity,
  positions: GeoCoordinate[],
): void {
  if (!entity.polyline?.positions) return;
  (entity.polyline.positions as Cesium.ConstantProperty).setValue(
    positions.map(toCartesian3),
  );
}

/**
 * 更新 Entity 的文字标签
 */
export function updateEntityLabel(entity: Cesium.Entity, label: string): void {
  if (entity.label) {
    entity.label.text = new Cesium.ConstantProperty(label);
  } else {
    entity.label = new Cesium.LabelGraphics({
      text: new Cesium.ConstantProperty(label),
      font: new Cesium.ConstantProperty('bold 16px "Microsoft YaHei", sans-serif'),
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.BLACK,
      outlineWidth: new Cesium.ConstantProperty(4),
      style: new Cesium.ConstantProperty(Cesium.LabelStyle.FILL_AND_OUTLINE),
      verticalOrigin: new Cesium.ConstantProperty(Cesium.VerticalOrigin.BOTTOM),
      pixelOffset: new Cesium.ConstantProperty(new Cesium.Cartesian2(0, -18)),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
  }
}

// ===== Entity 删除 =====

/**
 * 从 Viewer 中移除指定 ID 的 Entity
 */
export function removeEntity(viewer: Cesium.Viewer, id: string): boolean {
  const entity = viewer.entities.getById(id);
  if (!entity) return false;
  viewer.entities.remove(entity);
  return true;
}

/**
 * 清空所有 Entity（通常在重新加载场景前调用）
 */
export function removeAllEntities(viewer: Cesium.Viewer): void {
  viewer.entities.removeAll();
}

// ===== 样式控制 =====

/**
 * 高亮 / 取消高亮 Entity
 * - 高亮：放大点像素 + 白色外边框变粗
 * - 取消：恢复默认像素
 */
export function highlightEntity(entity: Cesium.Entity, isHighlighted: boolean): void {
  if (entity.point) {
    const baseSize = DEFAULT_POINT_SIZE;
    if (isHighlighted) {
      entity.point.pixelSize = new Cesium.ConstantProperty(baseSize * HIGHLIGHT_SCALE);
      entity.point.outlineWidth = new Cesium.ConstantProperty(2);
      entity.point.outlineColor = new Cesium.ConstantProperty(Cesium.Color.WHITE);
    } else {
      entity.point.pixelSize = new Cesium.ConstantProperty(baseSize);
      entity.point.outlineWidth = new Cesium.ConstantProperty(1);
    }
  }

  if (entity.polygon && isHighlighted) {
    entity.polygon.outlineWidth = new Cesium.ConstantProperty(DEFAULT_OUTLINE_WIDTH * 2);
  } else if (entity.polygon) {
    entity.polygon.outlineWidth = new Cesium.ConstantProperty(DEFAULT_OUTLINE_WIDTH);
  }
}

/**
 * 按 ID 前缀批量设置 Entity 显隐
 *
 * @example
 * setEntityVisibility(viewer, 'warehouse-', false)  // 隐藏所有仓库
 * setEntityVisibility(viewer, 'nofly-', true)       // 显示所有禁飞区
 */
export function setEntityVisibility(
  viewer: Cesium.Viewer,
  idPrefix: string,
  visible: boolean,
): number {
  let count = 0;
  for (let i = viewer.entities.values.length - 1; i >= 0; i--) {
    const entity = viewer.entities.values[i];
    if (entity.id.startsWith(idPrefix)) {
      entity.show = visible;
      count++;
    }
  }
  return count;
}

/**
 * 获取指定前缀的所有 Entity ID
 */
export function getEntityIdsByPrefix(viewer: Cesium.Viewer, idPrefix: string): string[] {
  const ids: string[] = [];
  for (let i = 0; i < viewer.entities.values.length; i++) {
    const entity = viewer.entities.values[i];
    if (entity.id.startsWith(idPrefix)) {
      ids.push(entity.id);
    }
  }
  return ids;
}

// ===== 坐标转换 =====

/**
 * 屏幕坐标 → WGS84 地理坐标
 * @returns 地图交点坐标，无交点时返回 null
 */
export function screenToWGS84(
  viewer: Cesium.Viewer,
  screenPos: Cesium.Cartesian2,
): Cesium.Cartographic | null {
  const cartesian = viewer.scene.pickPosition(screenPos);
  if (!cartesian || !Cesium.defined(cartesian)) {
    // 未命中地形/Entity，尝试用椭球体拾取
    const rayCartesian = viewer.camera.pickEllipsoid(
      screenPos,
      viewer.scene.globe.ellipsoid,
    );
    if (!rayCartesian || !Cesium.defined(rayCartesian)) return null;
    return Cesium.Cartographic.fromCartesian(rayCartesian);
  }
  return Cesium.Cartographic.fromCartesian(cartesian);
}

/**
 * Cesium Cartographic → GeoCoordinate
 */
export function cartographicToGeo(cartographic: Cesium.Cartographic): GeoCoordinate {
  return fromCartographic(cartographic);
}

// ===== 相机 =====

export interface FlyToOffset {
  /** 距实体中心距离（米），默认 500 */
  range?: number;
  /** 俯仰角（度），默认 -45 */
  pitch?: number;
}

/**
 * 飞向指定 Entity
 */
export function flyToEntity(
  viewer: Cesium.Viewer,
  entity: Cesium.Entity,
  offset: FlyToOffset = {},
): void {
  const { range = 500, pitch = -45 } = offset;

  viewer.flyTo(entity, {
    offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(pitch), range),
    duration: 1.0,
  });
}

/**
 * 飞向指定 WGS84 坐标
 */
export function flyToCoordinate(
  viewer: Cesium.Viewer,
  coord: GeoCoordinate,
  altitudeOffset = 500,
): void {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(
      coord.lon,
      coord.lat,
      (coord.altitude_m ?? 0) + altitudeOffset,
    ),
    orientation: {
      heading: Cesium.Math.toRadians(0),
      pitch: Cesium.Math.toRadians(-45),
      roll: 0,
    },
    duration: 1.0,
  });
}

/** 默认俯角（度）：-90 为正俯视，-60 带一点倾斜更立体 */
export const DEFAULT_PITCH_DEG = -60;

/**
 * 俯瞰某个点：目标点位于画面正中，相机落在 altitude_m 这个高度上。
 *
 * 与 flyToCoordinate 的区别：那个是把相机搬到目标点上方，倾斜俯视时画面中心会偏出目标
 * （俯角 -60°、高度 9600 m 时偏北约 5.5 km），范围小的场景会被推出画面。
 * 这里用斜距 + 俯角定位相机，目标点稳定落在正中。
 */
export function lookAtPoint(
  viewer: Cesium.Viewer,
  coord: GeoCoordinate,
  altitude_m: number,
  pitchDeg = DEFAULT_PITCH_DEG,
  duration = 1.5,
): void {
  const pitch = Cesium.Math.toRadians(pitchDeg);
  // 斜距 = 高度 / sin(俯角)，这样相机正好落在 altitude_m 的高度上
  const range = Math.abs(altitude_m / Math.sin(pitch));
  viewer.camera.flyToBoundingSphere(
    new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(coord.lon, coord.lat, 0), 0),
    { offset: new Cesium.HeadingPitchRange(0, pitch, range), duration },
  );
}

// ===== 视口取景 =====

/** 场景只有一个对象、算不出跨度时的兜底跨度（km），保证镜头不贴地 */
const SINGLE_POINT_SPAN_KM = 1.5;

/** 还没加载数据时的默认相机高度（米），按默认观察跨度换算 */
export const DEFAULT_VIEW_ALTITUDE_M = altitudeForSpanKm(DEFAULT_SPAN_KM);

/**
 * 离群点判定系数：代表点距中心超过「中位距离 × 该倍数」才算离群。
 *
 * 取 8 倍是为了对真实场景里的长条形、双簇数据保持宽容（那类数据最远点也就中位数的 2~3 倍），
 * 同时把「一个点在一千公里外」这种一眼假的坐标挑出来。
 */
const OUTLIER_MEDIAN_FACTOR = 8;
/**
 * 离群点判定的绝对下限（米）。
 *
 * 再紧凑的场景也可能有一个正常但偏远的对象，不能因为中位距离小就把它判成离群。
 * 100 km 远超所有模板的范围（最大的 rural 是 50 km），但离「上海中心混进一个北京坐标」
 * 那种上千公里的错误差着一个数量级。
 */
const OUTLIER_MIN_RADIUS_M = 100_000;

interface BoundsObject {
  /** 报错时用来告诉用户是哪个对象 */
  label: string;
  verts: Array<{ lon: number; lat: number }>;
  /** 代表点：点对象取自身，多边形取顶点均值。判定离群看它，避免长多边形靠顶点数压倒中位数 */
  ref: { lon: number; lat: number };
}

/** 收集参与取景的对象及其顶点。点对象取 position，面对象取 polygon */
function collectBoundsObjects(layers: ObjectsLayerData): BoundsObject[] {
  const result: BoundsObject[] = [];
  for (const [layerKey, objs] of Object.entries(layers)) {
    if (!Array.isArray(objs)) continue;
    for (const obj of objs as MapObject[]) {
      const raw = obj.polygon?.length ? obj.polygon : obj.position ? [obj.position] : [];
      const verts = raw.filter(
        (p) => Number.isFinite(p?.lon) && Number.isFinite(p?.lat),
      ) as Array<{ lon: number; lat: number }>;
      if (verts.length === 0) continue;

      const sum = verts.reduce(
        (acc, p) => ({ lon: acc.lon + p.lon, lat: acc.lat + p.lat }),
        { lon: 0, lat: 0 },
      );
      result.push({
        label: `${layerKey}/${obj.name || obj.id}`,
        verts,
        ref: { lon: sum.lon / verts.length, lat: sum.lat / verts.length },
      });
    }
  }
  return result;
}

/** 中位数中心：比包围盒中点抗离群，一两个坏坐标拖不动它 */
function medianRef(objects: BoundsObject[]): { lon: number; lat: number } {
  const lons = objects.map((o) => o.ref.lon).sort((a, b) => a - b);
  const lats = objects.map((o) => o.ref.lat).sort((a, b) => a - b);
  const mid = Math.floor(objects.length / 2);
  const pick = (sorted: number[]) =>
    sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { lon: pick(lons), lat: pick(lats) };
}

/**
 * 从对象集合算出中心与观察跨度（km）。
 *
 * 用包围盒对角线当跨度：点对象和多边形（道路/建筑/禁飞区）的顶点都算进去。
 * 一个有效坐标都没有时返回 null。
 *
 * **不能直接对全体顶点取包围盒**。只要混进一个坏坐标 —— 例如模板生成时只传了中心经度、
 * 纬度退回模板内置的北京值，得到「上海经度 + 北京纬度」这种点 —— 包围盒就会被撑到上千公里，
 * 中心点跑到海里去，相机高度按 1200 m/km 换算直接上百万米，整个场景在画面里缩成一个点。
 * 所以这里先用中位数定位「数据实际在哪」，丢掉离群的整对象，再按剩下的算包围盒。
 * 被丢掉的对象照常渲染，只是不参与取景，并且会在控制台点名报出来。
 */
export function layersBounds(
  layers: ObjectsLayerData,
): { center: GeoCoordinate; spanKm: number } | null {
  const objects = collectBoundsObjects(layers);
  if (objects.length === 0) return null;

  const ref = medianRef(objects);
  const measured = objects.map((obj) => ({ obj, distM: haversineDistance(ref, obj.ref) }));
  const distances = measured.map((m) => m.distM).sort((a, b) => a - b);
  const medianDist = distances[Math.floor(distances.length / 2)] ?? 0;
  const cutoffM = Math.max(medianDist * OUTLIER_MEDIAN_FACTOR, OUTLIER_MIN_RADIUS_M);

  const kept = measured.filter((m) => m.distM <= cutoffM).map((m) => m.obj);
  const outliers = measured.filter((m) => m.distM > cutoffM).map((m) => m.obj);

  if (outliers.length > 0) {
    console.warn(
      `[layersBounds] ${outliers.length} 个对象的坐标远离场景中心，已排除在取景之外` +
        `（对象本身仍会渲染，但镜头不会框住它们）：`,
      outliers.map((o) => `${o.label} @ ${o.ref.lon.toFixed(5)}, ${o.ref.lat.toFixed(5)}`),
    );
  }

  // 全被判成离群说明数据本身就是散的，那就别筛了，老老实实按全体算
  const use = kept.length > 0 ? kept : objects;

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const obj of use) {
    for (const p of obj.verts) {
      minLon = Math.min(minLon, p.lon);
      minLat = Math.min(minLat, p.lat);
      maxLon = Math.max(maxLon, p.lon);
      maxLat = Math.max(maxLat, p.lat);
    }
  }

  return {
    center: { lon: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 },
    spanKm: haversineDistance({ lon: minLon, lat: minLat }, { lon: maxLon, lat: maxLat }) / 1000,
  };
}

/** 把镜头框到某个范围上；传 null 表示回到默认中心（上海） */
export function focusOnBounds(
  viewer: Cesium.Viewer,
  bounds: { center: GeoCoordinate; spanKm: number } | null,
): void {
  const center = bounds?.center ?? DEFAULT_CENTER;
  const altitude = altitudeForSpanKm(bounds?.spanKm ?? DEFAULT_SPAN_KM, SINGLE_POINT_SPAN_KM);
  lookAtPoint(viewer, center, altitude);
}

// ===== Entity 查询 =====

/**
 * 从 Entity ID 解析对象类型前缀
 * @example parseEntityPrefix('warehouse-abc123') → 'warehouse'
 */
export function parseEntityPrefix(entityId: string): string | null {
  // 前缀是不含 '-' 的 token，后端对象 id（UUID）含 '-'，必须切第一个分隔符而非最后一个
  const idx = entityId.indexOf('-');
  if (idx <= 0) return null;
  return entityId.slice(0, idx);
}

/**
 * Entity ID 前缀 → 图层 key 映射
 */
export const ENTITY_PREFIX_TO_LAYER: Record<string, string> = {
  'warehouse': 'warehouses',
  'cust': 'customers',
  'landing': 'landing_points',
  'rendezvous': 'rendezvous_points',
  'nofly': 'no_fly_zones',
  'heightlimit': 'height_zones',
  'building': 'buildings',
  'road': 'roads',
  'corridor': 'corridors',
  'airspace': 'airspace_layers',
  'disturbance': 'disturbance_zones',
};

// ===== 场景对象批量渲染 =====

interface RenderSceneConfig {
  warehouses: { prefix: string; color: Cesium.Color };
  customers: { prefix: string; color: Cesium.Color };
  landing_points: { prefix: string; color: Cesium.Color };
  rendezvous_points: { prefix: string; color: Cesium.Color };
  no_fly_zones: { prefix: string; color: Cesium.Color; outline: Cesium.Color };
  height_zones: { prefix: string; color: Cesium.Color; outline: Cesium.Color };
}

const DEFAULT_RENDER_CONFIG: RenderSceneConfig = {
  warehouses: { prefix: 'warehouse', color: LAYER_COLORS.warehouse },
  customers: { prefix: 'cust', color: LAYER_COLORS.customer },
  landing_points: { prefix: 'landing', color: LAYER_COLORS.landing_point },
  rendezvous_points: { prefix: 'rendezvous', color: LAYER_COLORS.rendezvous },
  no_fly_zones: { prefix: 'nofly', color: LAYER_COLORS.no_fly_zone, outline: LAYER_COLORS.no_fly_zone_outline },
  height_zones: { prefix: 'heightlimit', color: LAYER_COLORS.height_zone, outline: LAYER_COLORS.height_zone_outline },
};

/** 将后端 ObjectsLayerData 渲染到 Cesium 地图 */
export function renderScenarioObjects(viewer: Cesium.Viewer, layers: ObjectsLayerData): number {
  let count = 0;
  // 清空旧数据
  const existingIds = new Set<string>();
  for (const layerKey of Object.keys(DEFAULT_RENDER_CONFIG)) {
    const prefix = (DEFAULT_RENDER_CONFIG as unknown as Record<string, unknown>)[layerKey] as { prefix: string } | undefined;
    if (prefix) {
      getEntityIdsByPrefix(viewer, prefix.prefix).forEach((id) => existingIds.add(id));
    }
  }
  existingIds.forEach((id) => removeEntity(viewer, id));
  // 清掉旧的建筑参考图层 Entity（每次重新渲染）
  getEntityIdsByPrefix(viewer, 'building').forEach((id) => removeEntity(viewer, id));

  // 先收集所有点对象（有 position 且非面状）的水平坐标，按位置聚类计算标签堆叠偏移，
  // 避免同位置对象（仓库/客户点/起降点/汇合点）标签重叠
  const pointItems: { id: string; lon: number; lat: number }[] = [];
  for (const [layerKey, cfg] of Object.entries(DEFAULT_RENDER_CONFIG)) {
    const objs = (layers as unknown as Record<string, MapObject[]>)[layerKey];
    if (!Array.isArray(objs)) continue;
    for (const obj of objs) {
      if (!obj.position) continue;
      if (obj.polygon && obj.polygon.length >= 3) continue;
      pointItems.push({
        id: `${cfg.prefix}-${obj.id}`,
        lon: obj.position.lon,
        lat: obj.position.lat,
      });
    }
  }
  const labelOffsets = computeLabelOffsets(pointItems, LABEL_CLUSTER_DIST_M, LABEL_STACK_SPACING_PX);

  for (const [layerKey, cfg] of Object.entries(DEFAULT_RENDER_CONFIG)) {
    const objs = (layers as unknown as Record<string, MapObject[]>)[layerKey];
    if (!Array.isArray(objs)) continue;

    for (const obj of objs) {
      // 面状对象（有 polygon）
      if (obj.polygon && obj.polygon.length >= 3) {
        createPolygonEntity(viewer, {
          id: `${cfg.prefix}-${obj.id}`,
          positions: obj.polygon,
          fillColor: (cfg as { outline: Cesium.Color }).outline
            ? cfg.color
            : cfg.color,
          outlineColor: (cfg as { outline: Cesium.Color }).outline || cfg.color,
          name: obj.name || undefined,
        });
        count++;
      }
      // 点对象（有 position）
      else if (obj.position) {
        const iconUrl = getIconForLayer(layerKey) || undefined;
        createPointEntity(viewer, {
          id: `${cfg.prefix}-${obj.id}`,
          position: obj.position,
          color: cfg.color,
          label: obj.name || undefined,
          pixelSize: 10,
          iconUrl,
          labelOffsetY: labelOffsets.get(`${cfg.prefix}-${obj.id}`) ?? 0,
        });
        count++;
      }
    }
  }

  // 道路不再画线：几十上百条深灰折线糊在地图上很难看。
  // 注意别顺手删掉调用方那行 setRoadNetwork(buildRoadNetwork(layers.roads))——
  // UGV 沿路网行驶靠的是那份数据，与画不画线无关。

  // 渲染建筑（多边形，半透明参考层）
  for (const building of layers.buildings ?? []) {
    if (building.polygon && building.polygon.length >= 3) {
      createPolygonEntity(viewer, {
        id: `building-${building.id}`,
        positions: building.polygon,
        fillColor: LAYER_COLORS.building,
        outlineColor: LAYER_COLORS.building_outline,
        clampToGround: true,
        name: building.name || undefined,
      });
      count++;
    }
  }

  return count;
}
