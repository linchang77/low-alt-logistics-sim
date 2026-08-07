<template>
  <div class="console-page">
    <!-- 顶部：场景选择 + 控制栏 -->
    <div class="top-bar">
      <div class="bar-row">
        <el-select v-model="selectedScenarioId" placeholder="选择场景..." size="small" style="width:200px" clearable @change="onScenarioChange">
          <el-option v-for="s in scenarioList" :key="s.id" :label="s.name" :value="s.id" />
        </el-select>
        <el-button size="small" @click="refreshAll" :loading="loading">刷新</el-button>
        <el-tag v-if="!selectedScenarioId" size="small" type="info">请先选择场景</el-tag>
        <el-tag :type="mapReady?'success':'info'" size="small" effect="dark">{{mapReady?'地图就绪':'加载中...'}}</el-tag>
      </div>
      <ControlBar :status="simStore.status" :simulation-time="simStore.simulationTime" :ticking="simStore.isTicking" @prepare="doPrepare" @start="doStart" @pause="doPause" @tick="doTick" @complete="doComplete" @reset="doReset" />
    </div>

    <!-- 主体区域 -->
    <div class="main-area">
      <!-- 左侧：Cesium 地图 -->
      <div class="map-panel">
        <CesiumMap ref="mapRef" :lon="116.3974" :lat="39.9093" :altitude_m="10000" :terrain="false" @ready="onMapReady" @click="onMapClick" @camera-changed="onCameraChanged" />
        <!-- 坐标信息 -->
        <div v-if="clickCoord" class="coord-overlay">{{clickCoord}}</div>
      </div>

      <!-- 右侧：面板区域 -->
      <div class="side-panel">
        <!-- 实时状态 -->
        <div class="panel-section">
          <h4>实时概览</h4>
          <StatusPanel />
        </div>

        <!-- 任务配置 + 生成 -->
        <div class="panel-section">
          <TaskGenerator ref="taskGenRef" :scenario-id="selectedScenarioId" />
        </div>

        <!-- ECharts 图表 -->
        <div class="panel-section">
          <h4>配送趋势</h4>
          <div ref="lineChartRef" class="chart-box"></div>
        </div>

        <!-- 事件面板 -->
        <div class="panel-section event-section">
          <EventPanel :events="simStore.events" @select="onEventSelect" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue';
import { ElMessage } from 'element-plus';
import CesiumMap from '@/components/map/CesiumMap.vue';
import ControlBar from './components/ControlBar.vue';
import StatusPanel from './components/StatusPanel.vue';
import TaskGenerator from './components/TaskGenerator.vue';
import EventPanel from './components/EventPanel.vue';
import { useSimulationStore } from '@stores/index';
import { getScenarios, getVehicles, getOrders, getTasks, getObjects, createRun, prepareRun, startRun, pauseRun, completeRun, tickRun, getRunResult } from '@/api/index';
import { unwrapPaginatedItems, unwrapResponse } from '@/utils/api';
import { renderScenarioObjects } from '@/utils/cesium-helpers';
import type { ScenarioPackage, ObjectsLayerData, SimulationEvent } from '@/types/index';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart } from 'echarts/charts';
import { TitleComponent,TooltipComponent,LegendComponent,GridComponent } from 'echarts/components';
import type { ECharts } from 'echarts';
import * as Cesium from 'cesium';

echarts.use([CanvasRenderer,LineChart,TitleComponent,TooltipComponent,LegendComponent,GridComponent]);

const simStore=useSimulationStore();
const selectedScenarioId=ref('');const scenarioList=ref<ScenarioPackage[]>([]);
const loading=ref(false);const taskGenRef=ref<InstanceType<typeof TaskGenerator>>();
const mapRef=ref<InstanceType<typeof CesiumMap>>();
const lineChartRef=ref<HTMLDivElement|null>(null);
let lineChart:ECharts|null=null;let cesiumViewer:Cesium.Viewer|null=null;

// 地图状态
const mapReady=ref(false);const clickCoord=ref('');const cameraInfo=ref('');
function onMapReady(viewer:Cesium.Viewer){cesiumViewer=viewer;mapReady.value=true}
function onMapClick(_cartesian:Cesium.Cartesian3,c:Cesium.Cartographic){clickCoord.value=`经 ${Cesium.Math.toDegrees(c.longitude).toFixed(4)} 纬 ${Cesium.Math.toDegrees(c.latitude).toFixed(4)}`}
function onCameraChanged(cam:{lon:number;lat:number;altitude_m:number}){cameraInfo.value=`${cam.altitude_m/1000}km`}

async function loadScenarios(){try{const res=await getScenarios({page:1,page_size:50});scenarioList.value=unwrapPaginatedItems<ScenarioPackage>(res.data)}catch{scenarioList.value=[]}}
async function loadScenarioObjects(){
  if(!selectedScenarioId.value||!cesiumViewer)return;
  try{const r=await getObjects(selectedScenarioId.value);const layers=unwrapResponse<ObjectsLayerData>(r.data);const count=renderScenarioObjects(cesiumViewer,layers);if(count>0)ElMessage.success(`已加载 ${count} 个地图对象`)}
  catch(e){console.warn('[Console] 加载场景对象失败:',e)}
}
async function refreshAll(){if(!selectedScenarioId.value)return;loading.value=true;try{await Promise.all([loadVehicles(),loadOrders(),loadTasks(),loadScenarioObjects()]);taskGenRef.value?.loadRefData()}finally{loading.value=false}}
async function loadVehicles(){if(!selectedScenarioId.value)return;try{const r=await getVehicles(selectedScenarioId.value);simStore.setVehicles(unwrapResponse(r.data)||[])}catch(e){console.warn('[Console] 加载车辆失败:',e)}}
async function loadOrders(){/* 仅用于初始化。运行中请使用 tick 响应中的 orders */if(!selectedScenarioId.value)return;try{const r=await getOrders(selectedScenarioId.value);simStore.setOrders(unwrapResponse(r.data)||[])}catch(e){console.warn('[Console] 加载订单失败:',e)}}
async function loadTasks(){/* 仅用于初始化。运行中请使用 tick 响应中的 tasks */if(!selectedScenarioId.value)return;try{const r=await getTasks(selectedScenarioId.value);simStore.setTasks(unwrapResponse(r.data)||[])}catch(e){console.warn('[Console] 加载任务失败:',e)}}
function onScenarioChange(){refreshAll()}

// 仿真控制
async function doPrepare(seed:number,stepSec:number){
  try{
    if(!simStore.runId){
      const r=await createRun(selectedScenarioId.value,{random_seed:seed,step_seconds:stepSec});
      const rid=unwrapResponse<{id:string}>(r.data).id;
      if(!rid){ElMessage.error('创建运行失败，未获取到 id');return}
      simStore.setRunId(rid);
    }
    await prepareRun(simStore.runId!);simStore.status='ready';ElMessage.success('仿真已就绪')
  }catch{/* 错误由拦截器显示 */}
}
async function doStart(){if(!simStore.runId)return;await startRun(simStore.runId!);simStore.status='running';ElMessage.success('仿真已启动')}
async function doPause(){if(!simStore.runId)return;await pauseRun(simStore.runId!);simStore.status='paused';ElMessage.success('仿真已暂停')}
async function doComplete(){if(!simStore.runId)return;await completeRun(simStore.runId!);simStore.status='completed';await loadRunResult();ElMessage.success('仿真已完成')}
async function doReset(){simStore.reset();ElMessage.success('仿真已重置，可开始新一轮')}

async function doTick(seconds:number){
  if(!simStore.runId||simStore.isTicking)return;
  simStore.setTicking(true);
  try{
    const r=await tickRun(simStore.runId!,seconds||1);
    const d=unwrapResponse(r.data);
    if(d.vehicles)simStore.setVehicles(d.vehicles);
    if(d.orders)simStore.setOrders(d.orders);
    if(d.tasks)simStore.setTasks(d.tasks);
    if(d.conflicts)simStore.setConflicts(d.conflicts);
    if(d.run){const run=d.run as Record<string,unknown>;simStore.simulationTime=(run.simulation_time as string)||simStore.simulationTime;if(run.status)simStore.status=run.status as typeof simStore.status}
    // 从 tick 数据推导基础指标
    const vs=d.vehicles||simStore.vehicles;
    const os=d.orders||simStore.orders;
    const delivered=os.filter((o:unknown)=>((o as Record<string,unknown>).status)==='delivered').length;
    const statuses=[...new Set(os.map((o:unknown)=>((o as Record<string,unknown>).status)))];
    console.log('[Tick] 订单状态分布:',statuses,'已完成:',delivered,'/总数:',os.length);
    simStore.setMetrics({
      ...simStore.metrics,
      active_uav_count:vs.filter((v:unknown)=>((v as Record<string,unknown>).vehicle_type)==='uav').length,
      active_ugv_count:vs.filter((v:unknown)=>((v as Record<string,unknown>).vehicle_type)==='ugv').length,
      total_orders:os.length,
      completed_orders:delivered,
      completion_rate:os.length?delivered/os.length:0,
      conflict_count:d.conflicts?.length||0,
    });
  }catch(e){console.warn('[Tick] 处理失败:',e)}finally{simStore.setTicking(false)}
}
async function loadRunResult(){if(!simStore.runId)return;try{const r=await getRunResult(simStore.runId);const d=unwrapResponse(r.data);console.log('[Results] 响应:',d);if(d.metrics){simStore.setMetrics({...simStore.metrics,...d.metrics})}if(d.events&&Array.isArray(d.events)){simStore.events=d.events.slice(-500)}}catch(e){console.warn('[Results] 加载失败:',e)}}
function onEventSelect(_ev:SimulationEvent){/* Day 4 后续：在地图定位关联实体 */}

// ECharts
onMounted(()=>{
  loadScenarios();
  nextTick(()=>{
    if(lineChartRef.value){lineChart=echarts.init(lineChartRef.value);lineChart.setOption({tooltip:{trigger:'axis'},xAxis:{type:'category',data:[]},yAxis:{type:'value',name:'配送量'},series:[{name:'UAV',type:'line',data:[],smooth:true,itemStyle:{color:'#409EFF'}},{name:'UGV',type:'line',data:[],smooth:true,itemStyle:{color:'#67C23A'}}],legend:{textStyle:{color:'#606266'},top:0},grid:{left:50,right:20,top:40,bottom:30}})}});
});
onUnmounted(()=>{lineChart?.dispose();simStore.reset()});
</script>

<style scoped>
.console-page{display:flex;flex-direction:column;height:100%;overflow:hidden}
.top-bar{display:flex;flex-direction:column;gap:8px;padding:8px 16px;background:#e8f4fd;border-bottom:1px solid #d4e8f5;flex-shrink:0}
.bar-row{display:flex;align-items:center;gap:10px}
.main-area{display:flex;flex:1;overflow:hidden}
.map-panel{flex:1;min-width:0;position:relative}
.coord-overlay{position:absolute;bottom:8px;left:8px;font-size:11px;font-family:monospace;color:#fff;background:rgba(0,0,0,.6);padding:2px 8px;border-radius:4px}
.side-panel{width:360px;flex-shrink:0;display:flex;flex-direction:column;background:#f5f7fa;overflow-y:auto;padding:10px;gap:10px}
.panel-section{background:#fff;border:1px solid #e8e8e8;border-radius:6px;padding:10px}
.panel-section h4{margin:0 0 8px;font-size:14px;color:#303133}
.event-section{flex:1;min-height:200px;overflow:hidden}
.chart-box{width:100%;height:180px}
</style>
