/**
 * Cesium 标签防重叠工具
 *
 * 根据点的水平位置做贪心聚类，为「同一位置 / 同一航线上挤在一起」的点计算
 * 标签的垂直堆叠偏移，避免标签相互重叠。车辆标签与地图对象标签共用此逻辑。
 */

export interface LabelPoint {
  id: string;
  lon: number;
  lat: number;
}

/** 小范围（<1km）水平距离近似，单位米 */
export function roughDistanceM(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
): number {
  const latRad = (lat1 * Math.PI) / 180;
  const dx = (lon2 - lon1) * 111320 * Math.cos(latRad);
  const dy = (lat2 - lat1) * 110540;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * 按位置贪心聚类，返回每个点的标签垂直偏移。
 *
 * @param points 带水平坐标的点
 * @param clusterDistM 视为「同一位置」的水平距离阈值（米）
 * @param spacingPx 相邻标签的垂直间距（像素）
 * @returns id → 相对基础位置的垂直偏移（像素）
 */
export function computeLabelOffsets(
  points: LabelPoint[],
  clusterDistM: number,
  spacingPx: number,
): Map<string, number> {
  const offsets = new Map<string, number>();

  type Cluster = { sumLon: number; sumLat: number; count: number; ids: string[] };
  const clusters: Cluster[] = [];

  for (const it of points) {
    let joined = false;
    for (const c of clusters) {
      const clon = c.sumLon / c.count;
      const clat = c.sumLat / c.count;
      if (roughDistanceM(it.lon, it.lat, clon, clat) < clusterDistM) {
        c.sumLon += it.lon;
        c.sumLat += it.lat;
        c.count += 1;
        c.ids.push(it.id);
        joined = true;
        break;
      }
    }
    if (!joined) {
      clusters.push({ sumLon: it.lon, sumLat: it.lat, count: 1, ids: [it.id] });
    }
  }

  for (const c of clusters) {
    if (c.ids.length <= 1) {
      offsets.set(c.ids[0], 0);
      continue;
    }
    c.ids.sort();
    const center = (c.ids.length - 1) / 2;
    c.ids.forEach((id, i) => offsets.set(id, (i - center) * spacingPx));
  }

  return offsets;
}
