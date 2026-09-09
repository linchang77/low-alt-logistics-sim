/**
 * 道路网络工具
 *
 * 从后端 roads 折线构建轻量路网（顶点 + 邻接表），用于：
 * - UGV 轨迹沿道路插值（不直线穿建筑）
 * - UGV 图标运动动画沿道路行进
 *
 * 纯函数 + 模块级缓存：仿真控制台加载场景对象后调用 buildRoadNetwork 并 setRoadNetwork，
 * 车辆/轨迹工具通过 getRoadNetwork 读取（无路网时回退到直线插值）。
 */

import type { GeoCoordinate, MapObject } from '@/types/index';
import { haversineDistance } from '@/utils/coord';

export interface RoadNetwork {
  /** 顶点（经纬度） */
  nodes: GeoCoordinate[];
  /** 邻接表：nodeIndex → [邻居节点索引, 距离米][] */
  adjacency: Array<Array<[number, number]>>;
  /** 道路段：[端点A索引, 端点B索引] */
  segments: Array<[number, number]>;
}

/** 吸附结果：最近道路段的两个端点节点 + 投影点 */
export interface SnapResult {
  nodeA: number;
  nodeB: number;
  point: GeoCoordinate;
}

/** 节点去重键：经纬度取 7 位小数（约 1cm），用于合并共享顶点使路口连通 */
function nodeKey(c: GeoCoordinate): string {
  return `${c.lon.toFixed(7)},${c.lat.toFixed(7)}`;
}

/** 构建道路网络；roads 为空或无可取顶点时返回 null */
export function buildRoadNetwork(roads: MapObject[]): RoadNetwork | null {
  if (!roads || roads.length === 0) return null;

  const nodeIndexByKey = new Map<string, number>();
  const nodes: GeoCoordinate[] = [];
  const segments: Array<[number, number]> = [];

  const getOrAddNode = (c: GeoCoordinate): number => {
    const key = nodeKey(c);
    const existing = nodeIndexByKey.get(key);
    if (existing !== undefined) return existing;
    const idx = nodes.length;
    nodes.push({ lon: c.lon, lat: c.lat });
    nodeIndexByKey.set(key, idx);
    return idx;
  };

  for (const road of roads) {
    const pts = road.polygon;
    if (!pts || pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = getOrAddNode(pts[i]);
      const b = getOrAddNode(pts[i + 1]);
      if (a === b) continue;
      segments.push([a, b]);
    }
  }

  if (nodes.length < 2) return null;

  const adjacency: Array<Array<[number, number]>> = nodes.map(() => []);
  for (const [a, b] of segments) {
    const d = haversineDistance(nodes[a], nodes[b]);
    adjacency[a].push([b, d]);
    adjacency[b].push([a, d]);
  }

  return { nodes, adjacency, segments };
}

/** 点到线段最近点的参数 t（局部平面近似，道路段很短时误差可忽略），范围 0~1 */
function projectOnSegment(p: GeoCoordinate, a: GeoCoordinate, b: GeoCoordinate): number {
  const dx = b.lon - a.lon;
  const dy = b.lat - a.lat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return 0;
  return ((p.lon - a.lon) * dx + (p.lat - a.lat) * dy) / lenSq;
}

/** 把坐标投影到最近道路段，返回该段两端节点与投影点；无路网返回 null */
export function snapToRoad(net: RoadNetwork, coord: GeoCoordinate): SnapResult | null {
  if (!net || net.segments.length === 0) return null;

  let best: SnapResult | null = null;
  let bestDist = Infinity;

  for (const [ai, bi] of net.segments) {
    const a = net.nodes[ai];
    const b = net.nodes[bi];
    const t = Math.max(0, Math.min(1, projectOnSegment(coord, a, b)));
    const point: GeoCoordinate = {
      lon: a.lon + (b.lon - a.lon) * t,
      lat: a.lat + (b.lat - a.lat) * t,
    };
    const d = haversineDistance(coord, point);
    if (d < bestDist) {
      bestDist = d;
      best = { nodeA: ai, nodeB: bi, point };
    }
  }

  return best;
}

/** 用 Dijkstra 求沿道路从 from 到 to 的路径（顶点序列）；不连通/无路网返回 null */
export function findPathAlongRoads(
  net: RoadNetwork,
  from: GeoCoordinate,
  to: GeoCoordinate,
): GeoCoordinate[] | null {
  const fromSnap = snapToRoad(net, from);
  const toSnap = snapToRoad(net, to);
  if (!fromSnap || !toSnap) return null;

  // 起终点几乎重合
  if (haversineDistance(fromSnap.point, toSnap.point) < 1) {
    return [fromSnap.point, toSnap.point];
  }

  const n = net.nodes.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number | null>(n).fill(null);
  const visited = new Array<boolean>(n).fill(false);

  // 简单有序数组实现的优先队列（节点数通常几十到几百，性能足够）
  const queue: Array<[number, number]> = [];
  const push = (d: number, node: number) => {
    queue.push([d, node]);
    queue.sort((x, y) => x[0] - y[0]);
  };

  // 多源起点：fromSnap 到其所在段两端节点的距离
  const dA = haversineDistance(fromSnap.point, net.nodes[fromSnap.nodeA]);
  const dB = haversineDistance(fromSnap.point, net.nodes[fromSnap.nodeB]);
  dist[fromSnap.nodeA] = dA;
  dist[fromSnap.nodeB] = dB;
  push(dA, fromSnap.nodeA);
  push(dB, fromSnap.nodeB);

  while (queue.length > 0) {
    const [d, u] = queue.shift()!;
    if (visited[u]) continue;
    visited[u] = true;
    for (const [v, w] of net.adjacency[u]) {
      if (visited[v]) continue;
      const nd = d + w;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        push(nd, v);
      }
    }
  }

  // 选到达 toSnap.point 总代价最小的端点
  const costA = dist[toSnap.nodeA] + haversineDistance(net.nodes[toSnap.nodeA], toSnap.point);
  const costB = dist[toSnap.nodeB] + haversineDistance(net.nodes[toSnap.nodeB], toSnap.point);
  const endNode = costA <= costB ? toSnap.nodeA : toSnap.nodeB;
  if (dist[endNode] === Infinity) return null;

  // 回溯节点路径（终点 → 起点）
  const nodePath: GeoCoordinate[] = [];
  let cur: number | null = endNode;
  while (cur !== null) {
    nodePath.push(net.nodes[cur]);
    cur = prev[cur];
  }
  nodePath.reverse();

  const result: GeoCoordinate[] = [fromSnap.point, ...nodePath, toSnap.point];

  // 去重相邻几乎重合的点
  const dedup: GeoCoordinate[] = [];
  for (const p of result) {
    const last = dedup[dedup.length - 1];
    if (last && haversineDistance(last, p) < 0.5) continue;
    dedup.push(p);
  }

  return dedup.length >= 2 ? dedup : null;
}

// ===== 模块级缓存 =====

let cachedNetwork: RoadNetwork | null = null;

export function setRoadNetwork(net: RoadNetwork | null): void {
  cachedNetwork = net;
}

export function getRoadNetwork(): RoadNetwork | null {
  return cachedNetwork;
}
