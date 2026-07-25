<template>
  <div class="console-page">
    <!-- 顶部信息栏 -->
    <div class="top-bar">
      <el-tag :type="mapReady ? 'success' : 'info'" size="small" effect="dark">
        {{ mapReady ? '地图就绪' : '加载中...' }}
      </el-tag>
      <el-tag type="success" size="small" effect="dark">
        图表就绪
      </el-tag>
      <div class="coord-info" v-if="clickCoord">
        点击坐标: {{ clickCoord }}
      </div>
      <div class="camera-info" v-if="cameraInfo">
        视角: {{ cameraInfo }}
      </div>
    </div>

    <!-- 主体区域 -->
    <div class="main-area">
      <!-- 左侧：Cesium 地图 -->
      <div class="map-panel">
        <CesiumMap
          :lon="116.3974"
          :lat="39.9093"
          :altitude_m="100000"
          :terrain="false"
          @ready="onMapReady"
          @click="onMapClick"
          @camera-changed="onCameraChanged"
        />
      </div>

      <!-- 右侧：ECharts 图表 + 信息 -->
      <div class="side-panel">
        <!-- 折线图 -->
        <div class="chart-section">
          <h3>配送效率趋势</h3>
          <div ref="lineChartRef" class="chart-box"></div>
        </div>

        <!-- 饼图 -->
        <div class="chart-section">
          <h3>载具状态分布</h3>
          <div ref="pieChartRef" class="chart-box"></div>
        </div>

        <!-- 操作说明 -->
        <div class="instruction">
          <p><strong>地图操作：</strong></p>
          <p>🖱 左键拖动：旋转视角</p>
          <p>🖱 右键拖动：缩放</p>
          <p>🖱 滚轮：缩放</p>
          <p>🖱 左键点击：拾取坐标</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import CesiumMap from '@/components/map/CesiumMap.vue';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart, PieChart } from 'echarts/charts';
import {
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
} from 'echarts/components';
import type { ECharts } from 'echarts';
import * as Cesium from 'cesium';

// 按需注册 ECharts
echarts.use([
  CanvasRenderer,
  LineChart,
  PieChart,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
]);

// ===== 地图状态 =====
const mapReady = ref(false);
const clickCoord = ref('');
const cameraInfo = ref('');

function onMapReady() {
  mapReady.value = true;
}

function onMapClick(_cartesian: Cesium.Cartesian3, cartographic: Cesium.Cartographic) {
  const lon = Cesium.Math.toDegrees(cartographic.longitude).toFixed(6);
  const lat = Cesium.Math.toDegrees(cartographic.latitude).toFixed(6);
  const alt = cartographic.height.toFixed(1);
  clickCoord.value = `经度 ${lon}°  纬度 ${lat}°  高度 ${alt}m`;
}

function onCameraChanged(camera: {
  lon: number;
  lat: number;
  altitude_m: number;
}) {
  cameraInfo.value = `经 ${camera.lon.toFixed(2)}° 纬 ${camera.lat.toFixed(2)}° 高 ${(camera.altitude_m / 1000).toFixed(1)}km`;
}

// ===== ECharts 图表 =====
const lineChartRef = ref<HTMLDivElement | null>(null);
const pieChartRef = ref<HTMLDivElement | null>(null);
let lineChart: ECharts | null = null;
let pieChart: ECharts | null = null;

onMounted(() => {
  // 折线图
  if (lineChartRef.value) {
    lineChart = echarts.init(lineChartRef.value, 'dark');
    lineChart.setOption({
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00'],
        axisLabel: { color: '#a0a0b8' },
      },
      yAxis: {
        type: 'value',
        name: '配送量（件）',
        axisLabel: { color: '#a0a0b8' },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      series: [
        {
          name: 'UAV',
          type: 'line',
          data: [120, 132, 101, 134, 190, 230, 210],
          smooth: true,
          itemStyle: { color: '#409EFF' },
        },
        {
          name: 'UGV',
          type: 'line',
          data: [60, 72, 55, 80, 95, 110, 130],
          smooth: true,
          itemStyle: { color: '#67C23A' },
        },
      ],
      legend: {
        textStyle: { color: '#a0a0b8' },
        top: 0,
      },
      grid: {
        left: 50,
        right: 20,
        top: 40,
        bottom: 30,
      },
    });
  }

  // 饼图
  if (pieChartRef.value) {
    pieChart = echarts.init(pieChartRef.value, 'dark');
    pieChart.setOption({
      tooltip: { trigger: 'item' },
      legend: {
        orient: 'vertical',
        right: 5,
        top: 'center',
        textStyle: { color: '#a0a0b8', fontSize: 11 },
      },
      series: [
        {
          type: 'pie',
          radius: ['45%', '75%'],
          center: ['40%', '50%'],
          label: { show: false },
          emphasis: {
            label: { show: true, fontSize: 14, fontWeight: 'bold' },
          },
          data: [
            { value: 35, name: '配送中', itemStyle: { color: '#409EFF' } },
            { value: 20, name: '待命中', itemStyle: { color: '#67C23A' } },
            { value: 10, name: '返航中', itemStyle: { color: '#E6A23C' } },
            { value: 8, name: '充电中', itemStyle: { color: '#909399' } },
            { value: 5, name: '维护中', itemStyle: { color: '#F56C6C' } },
          ],
        },
      ],
    });
  }
});

onUnmounted(() => {
  lineChart?.dispose();
  pieChart?.dispose();
});
</script>

<style scoped>
.console-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

/* 顶部信息栏 */
.top-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  background: rgba(22, 33, 62, 0.6);
  border-bottom: 1px solid #0f3460;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.coord-info,
.camera-info {
  font-size: 12px;
  color: #a0a0b8;
  font-family: 'Courier New', monospace;
  margin-left: 8px;
}

/* 主体 */
.main-area {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.map-panel {
  flex: 1;
  min-width: 0;
}

.side-panel {
  width: 320px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: rgba(10, 10, 26, 0.8);
  border-left: 1px solid #0f3460;
  overflow-y: auto;
  padding: 12px;
  gap: 12px;
}

.chart-section {
  display: flex;
  flex-direction: column;
}

.chart-section h3 {
  font-size: 13px;
  color: #e0e0e0;
  margin-bottom: 4px;
  font-weight: 500;
}

.chart-box {
  width: 100%;
  height: 200px;
  background: rgba(22, 33, 62, 0.3);
  border-radius: 6px;
  border: 1px solid rgba(15, 52, 96, 0.5);
}

/* 操作说明 */
.instruction {
  margin-top: auto;
  padding: 12px;
  background: rgba(22, 33, 62, 0.4);
  border-radius: 6px;
  border: 1px solid rgba(15, 52, 96, 0.5);
}

.instruction p {
  font-size: 12px;
  color: #a0a0b8;
  line-height: 1.8;
}

.instruction strong {
  color: #e0e0e0;
}
</style>
