/**
 * Cesium 地图对象 SVG 图标
 *
 * 为仓库、客户点、起降点、汇合点、UAV、UGV 提供对应的图标 Data URI，
 * 用于 BillboardGraphics.image 属性。
 */

/** 将 SVG 字符串转为 data: URI */
function svgDataUri(svg: string): string {
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

// ===== 仓库图标（建筑 + 屋顶） =====
const WAREHOUSE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">
  <rect x="6" y="20" width="36" height="22" rx="2" fill="#3b82f6" stroke="#1d4ed8" stroke-width="1.5"/>
  <polygon points="4,20 24,4 44,20" fill="#60a5fa" stroke="#1d4ed8" stroke-width="1.5"/>
  <rect x="20" y="28" width="8" height="14" rx="1" fill="#1e40af"/>
  <line x1="20" y1="34" x2="28" y2="34" stroke="#93c5fd" stroke-width="1"/>
  <line x1="8" y1="14" x2="40" y2="14" stroke="#1d4ed8" stroke-width="1.5"/>
</svg>`;

// ===== 客户点图标（定位标记 + 人形） =====
const CUSTOMER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">
  <path d="M24 4C14.6 4 8 10.6 8 18c0 8 10 22 16 26 6-4 16-18 16-26C40 10.6 33.4 4 24 4z" fill="#22c55e" stroke="#166534" stroke-width="1.5"/>
  <circle cx="24" cy="16" r="6" fill="#bbf7d0" stroke="#166534" stroke-width="1"/>
  <path d="M14 32c0-6 4-10 10-10s10 4 10 10v4H14v-4z" fill="#bbf7d0" stroke="#166534" stroke-width="1"/>
</svg>`;

// ===== 起降点图标（十字靶标 + 平台） =====
const LANDING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">
  <circle cx="24" cy="24" r="20" fill="#eab308" stroke="#a16207" stroke-width="1.5"/>
  <circle cx="24" cy="24" r="14" fill="none" stroke="#fef9c3" stroke-width="1.5" stroke-dasharray="4 3"/>
  <circle cx="24" cy="24" r="6" fill="#fef9c3" stroke="#a16207" stroke-width="1.5"/>
  <line x1="12" y1="24" x2="36" y2="24" stroke="#a16207" stroke-width="1.5"/>
  <line x1="24" y1="12" x2="24" y2="36" stroke="#a16207" stroke-width="1.5"/>
  <circle cx="24" cy="24" r="3" fill="#ca8a04"/>
</svg>`;

// ===== 汇合点图标（菱形 + 握手箭头） =====
const RENDEZVOUS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">
  <polygon points="24,4 44,24 24,44 4,24" fill="#c084fc" stroke="#7e22ce" stroke-width="1.5"/>
  <circle cx="24" cy="24" r="8" fill="#f3e8ff" stroke="#7e22ce" stroke-width="1"/>
  <path d="M16 20l4-4-4-4" fill="none" stroke="#7e22ce" stroke-width="2" stroke-linecap="round"/>
  <path d="M32 28l-4 4 4 4" fill="none" stroke="#7e22ce" stroke-width="2" stroke-linecap="round"/>
  <circle cx="12" cy="12" r="3" fill="#a855f7"/>
  <circle cx="36" cy="36" r="3" fill="#a855f7"/>
</svg>`;

// ===== UAV 图标（四旋翼无人机俯视图，写实风格） =====
const UAV_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">
  <defs>
    <linearGradient id="uavBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#64748b"/>
      <stop offset="0.55" stop-color="#334155"/>
      <stop offset="1" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="uavArm" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#475569"/>
      <stop offset="1" stop-color="#1e293b"/>
    </linearGradient>
    <radialGradient id="uavProp" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#f8fafc" stop-opacity="0.06"/>
      <stop offset="0.55" stop-color="#e2e8f0" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#94a3b8" stop-opacity="0.5"/>
    </radialGradient>
  </defs>

  <!-- 旋翼（旋转模糊的半透明圆盘） -->
  <g stroke="#94a3b8" stroke-opacity="0.7" stroke-width="0.6">
    <circle cx="10" cy="10" r="8.5" fill="url(#uavProp)"/>
    <circle cx="38" cy="10" r="8.5" fill="url(#uavProp)"/>
    <circle cx="10" cy="38" r="8.5" fill="url(#uavProp)"/>
    <circle cx="38" cy="38" r="8.5" fill="url(#uavProp)"/>
  </g>

  <!-- 桨叶 -->
  <g fill="#e2e8f0" opacity="0.65">
    <ellipse cx="10" cy="10" rx="8" ry="2.4" transform="rotate(35 10 10)"/>
    <ellipse cx="10" cy="10" rx="8" ry="2.4" transform="rotate(125 10 10)"/>
    <ellipse cx="38" cy="10" rx="8" ry="2.4" transform="rotate(-35 38 10)"/>
    <ellipse cx="38" cy="10" rx="8" ry="2.4" transform="rotate(55 38 10)"/>
    <ellipse cx="10" cy="38" rx="8" ry="2.4" transform="rotate(145 10 38)"/>
    <ellipse cx="10" cy="38" rx="8" ry="2.4" transform="rotate(235 10 38)"/>
    <ellipse cx="38" cy="38" rx="8" ry="2.4" transform="rotate(55 38 38)"/>
    <ellipse cx="38" cy="38" rx="8" ry="2.4" transform="rotate(145 38 38)"/>
  </g>

  <!-- 电机座 -->
  <g fill="#0f172a" stroke="#475569" stroke-width="0.5">
    <circle cx="10" cy="10" r="2.8"/>
    <circle cx="38" cy="10" r="2.8"/>
    <circle cx="10" cy="38" r="2.8"/>
    <circle cx="38" cy="38" r="2.8"/>
  </g>

  <!-- 机臂 -->
  <g stroke="url(#uavArm)" stroke-width="3.2" stroke-linecap="round">
    <line x1="24" y1="24" x2="12" y2="12"/>
    <line x1="24" y1="24" x2="36" y2="12"/>
    <line x1="24" y1="24" x2="12" y2="36"/>
    <line x1="24" y1="24" x2="36" y2="36"/>
  </g>

  <!-- 机身（金属渐变） -->
  <rect x="16.5" y="16.5" width="15" height="15" rx="5" fill="url(#uavBody)" stroke="#0f172a" stroke-width="0.8"/>
  <ellipse cx="24" cy="20.5" rx="5.5" ry="2.2" fill="#94a3b8" opacity="0.35"/>

  <!-- 相机云台（机身前方凸起） -->
  <rect x="21" y="30.5" width="6" height="4.5" rx="1.2" fill="#0f172a" stroke="#334155" stroke-width="0.5"/>
  <circle cx="24" cy="33.5" r="1.7" fill="#1e293b" stroke="#38bdf8" stroke-width="0.7"/>

  <!-- 状态 LED -->
  <circle cx="24" cy="24" r="1.6" fill="#38bdf8"/>
</svg>`;

// ===== UGV 图标（卡车俯视图） =====
const UGV_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">
  <!-- 车身 -->
  <rect x="4" y="16" width="32" height="18" rx="3" fill="#4ade80" stroke="#166534" stroke-width="1.5"/>
  <!-- 驾驶舱 -->
  <rect x="30" y="10" width="12" height="12" rx="2" fill="#22c55e" stroke="#166534" stroke-width="1.5"/>
  <!-- 货箱线 -->
  <line x1="24" y1="16" x2="24" y2="34" stroke="#16a34a" stroke-width="1"/>
  <!-- 车轮 -->
  <circle cx="12" cy="36" r="3" fill="#1e293b" stroke="#0f172a" stroke-width="1"/>
  <circle cx="28" cy="36" r="3" fill="#1e293b" stroke="#0f172a" stroke-width="1"/>
  <circle cx="38" cy="24" r="2.5" fill="#1e293b" stroke="#0f172a" stroke-width="1"/>
  <!-- 前窗 -->
  <rect x="36" y="12" width="4" height="5" rx="0.5" fill="#bbf7d0"/>
</svg>`;

// ===== 导出 Data URI =====

export const ICON_DATA_URIS = {
  warehouse: svgDataUri(WAREHOUSE_SVG),
  customer: svgDataUri(CUSTOMER_SVG),
  landing_point: svgDataUri(LANDING_SVG),
  rendezvous: svgDataUri(RENDEZVOUS_SVG),
  uav: svgDataUri(UAV_SVG),
  ugv: svgDataUri(UGV_SVG),
} as const;

/** 根据图层 key 获取对应图标 */
export function getIconForLayer(layerKey: string): string | null {
  switch (layerKey) {
    case 'warehouses':
      return ICON_DATA_URIS.warehouse;
    case 'customers':
      return ICON_DATA_URIS.customer;
    case 'landing_points':
      return ICON_DATA_URIS.landing_point;
    case 'rendezvous_points':
      return ICON_DATA_URIS.rendezvous;
    default:
      return null;
  }
}
