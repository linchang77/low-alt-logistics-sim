import { ref, onMounted, onUnmounted, type Ref } from 'vue';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
} from 'echarts/charts';
import {
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  DataZoomComponent,
  ToolboxComponent,
} from 'echarts/components';
import type { EChartsOption, ECharts } from 'echarts';

// 按需注册
echarts.use([
  CanvasRenderer,
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  DataZoomComponent,
  ToolboxComponent,
]);

export function useECharts(
  containerRef: Ref<HTMLElement | null>,
  theme?: string,
) {
  const chartInstance = ref<ECharts | null>(null);

  /** 初始化图表 */
  function initChart() {
    if (!containerRef.value) return;
    chartInstance.value = echarts.init(containerRef.value, theme);
  }

  /** 设置图表配置 */
  function setOption(option: EChartsOption, notMerge = true) {
    chartInstance.value?.setOption(option, notMerge);
  }

  /** 响应式调整 */
  function resize() {
    chartInstance.value?.resize();
  }

  /** 销毁图表 */
  function dispose() {
    chartInstance.value?.dispose();
    chartInstance.value = null;
  }

  onMounted(() => {
    initChart();
  });

  onUnmounted(() => {
    dispose();
  });

  return {
    chartInstance,
    setOption,
    resize,
    dispose,
  };
}
