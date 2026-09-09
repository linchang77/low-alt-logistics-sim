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
      <ControlBar :status="simStore.status" :simulation-time="simStore.simulationTime" :ticking="simStore.isTicking" @prepare="doPrepare" @start="doStart" @pause="doPause" @tick="doTick" @stop="doStop" @reset="doReset" />
    </div>

    <!-- 主体区域 -->
    <div class="main-area">
      <!-- 左侧：Cesium 地图 -->
      <div class="map-panel">
        <CesiumMap ref="mapRef" :lon="116.3974" :lat="39.9093" :altitude_m="10000" :terrain="false" @ready="onMapReady" @click="onMapClick" @camera-changed="onCameraChanged" />
        <!-- 车辆图层（纯逻辑组件） -->
        <VehicleLayer :viewer="cesiumViewer" :auto-trajectory="true" :show-waypoints="showWaypoints" :show-trajectories="showTrajectories" @vehicle-click="onVehicleClick" />
        <!-- 车辆信息弹窗 -->
        <VehiclePopup :vehicle="selectedVehicle" :tasks="simStore.tasks" :popup-x="popupX" :popup-y="popupY" @close="selectedVehicle=null" />
        <!-- 坐标信息 -->
        <div v-if="clickCoord" class="coord-overlay">{{clickCoord}}</div>
        <!-- 图层快捷切换 -->
        <div class="map-layer-toggles" @mousedown.stop>
          <el-button size="small" :type="showTrajectories?'primary':''" plain @mousedown.stop="toggleTrajectories">轨迹线</el-button>
          <el-button size="small" :type="showWaypoints?'primary':''" plain @mousedown.stop="toggleWaypoints">航点</el-button>
        </div>
        <!-- 标签图层开关 -->
        <div class="label-layer-wrap">
          <LabelLayerToggle :visibility="labelLayers" @toggle="onToggleLabelLayer" />
        </div>
        <!-- 相机快捷视角 -->
        <div class="camera-shortcuts">
          <el-button size="small" circle @click="cameraTopView" title="顶视图">⬆</el-button>
          <el-button size="small" circle @click="cameraSideView" title="侧视图">◼</el-button>
          <el-button size="small" circle @click="cameraFollowUAV" title="跟随 UAV">🛸</el-button>
        </div>
      </div>

      <!-- 右侧：面板区域 -->
      <div class="side-panel">
        <!-- 当前算法配置 -->
        <div class="panel-section">
          <h4>算法配置</h4>
          <el-empty v-if="algorithmConfigs.length === 0" description="未启用算法" :image-size="40" />
          <div v-else class="algo-config-list">
            <div v-for="c in algorithmConfigs" :key="c.id" class="algo-config-item">
              <el-tag size="small" type="info" effect="plain">{{ categoryLabel(c.category) }}</el-tag>
              <span class="algo-config-name">{{ c.name }} · v{{ c.version }}</span>
            </div>
          </div>
        </div>

        <!-- 实时状态 -->
        <div class="panel-section">
          <h4>实时概览</h4>
          <StatusPanel :layer-names="layerNameMap" />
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
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { ElMessage } from 'element-plus';
import CesiumMap from '@/components/map/CesiumMap.vue';
import ControlBar from './components/ControlBar.vue';
import StatusPanel from './components/StatusPanel.vue';
import TaskGenerator from './components/TaskGenerator.vue';
import VehicleLayer from './components/VehicleLayer.vue';
import VehiclePopup from './components/VehiclePopup.vue';
import LabelLayerToggle from './components/LabelLayerToggle.vue';
import { useSimulationStore, useRunHistoryStore } from '@stores/index';
import { useSimulationWebSocket } from '@/composables/useSimulationWebSocket';
import { getScenarios, getObjects, createRun, prepareRun, startRun, pauseRun, stopRun, stepRun, getRunResult, getAlgorithmConfigs } from '@/api/index';
import { unwrapPaginatedItems, unwrapResponse } from '@/utils/api';
import { formatSimulationTime } from '@/utils/format';
import { categoryLabel } from '@/utils/algorithm-labels';
import { renderScenarioObjects } from '@/utils/cesium-helpers';
import { buildRoadNetwork, setRoadNetwork } from '@/utils/road-network';
import type { ScenarioPackage, ObjectsLayerData, Vehicle, SimulationRun, MapObject, AlgorithmConfig, SimulationTickResult, SimulationResult } from '@/types/index';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart } from 'echarts/charts';
import { TitleComponent,TooltipComponent,LegendComponent,GridComponent } from 'echarts/components';
import type { ECharts } from 'echarts';
import * as Cesium from 'cesium';

echarts.use([CanvasRenderer,LineChart,TitleComponent,TooltipComponent,LegendComponent,GridComponent]);

const simStore=useSimulationStore();
const runHistoryStore=useRunHistoryStore();
const simWs=useSimulationWebSocket();
const selectedScenarioId=ref('');const scenarioList=ref<ScenarioPackage[]>([]);
const loading=ref(false);const taskGenRef=ref<InstanceType<typeof TaskGenerator>>();
const lineChartRef=ref<HTMLDivElement|null>(null);
let lineChart:ECharts|null=null;let cesiumViewer:Cesium.Viewer|null=null;
// 高度层占用名称映射（working layer id → 名称，来自 run.config.source_id_maps.objects）
const airspaceLayers=ref<MapObject[]>([]);
const sourceIdMaps=ref<Record<string,Record<string,string>>|null>(null);
// 当前场景启用的算法配置（展示用）
const algorithmConfigs=ref<AlgorithmConfig[]>([]);
const layerNameMap=computed<Record<string,string>>(()=>{
  const map:Record<string,string>={};
  const objMap=sourceIdMaps.value?.objects;
  if(!objMap)return map;
  for(const layer of airspaceLayers.value){
    const workingId=objMap[layer.id];
    if(workingId)map[workingId]=layer.name;
  }
  return map;
});

// 地图状态
const mapReady=ref(false);const clickCoord=ref('');const cameraInfo=ref('');
function onMapReady(viewer:Cesium.Viewer){cesiumViewer=viewer;mapReady.value=true}
function onMapClick(_cartesian:Cesium.Cartesian3,c:Cesium.Cartographic){clickCoord.value=`经 ${Cesium.Math.toDegrees(c.longitude).toFixed(4)} 纬 ${Cesium.Math.toDegrees(c.latitude).toFixed(4)}`}
function onCameraChanged(cam:{lon:number;lat:number;altitude_m:number}){cameraInfo.value=`${cam.altitude_m/1000}km`}

// 车辆弹窗
const selectedVehicle=ref<Vehicle|null>(null);const popupX=ref(0);const popupY=ref(0);
const showTrajectories=ref(true);const showWaypoints=ref(true);
function onVehicleClick(vehicle:Vehicle,screenX:number,screenY:number){selectedVehicle.value=vehicle;popupX.value=screenX;popupY.value=screenY}
function toggleTrajectories(){showTrajectories.value=!showTrajectories.value}
function toggleWaypoints(){showWaypoints.value=!showWaypoints.value}

// ===== 标签图层（控制对象名称 title 显隐） =====
const labelLayers=reactive<Record<string,boolean>>({
  uav:true,ugv:true,warehouse:true,customer:true,landing:true,rendezvous:true,
});
/** 对象 id 前缀 → 标签图层 key（车辆按 vehicle_type 区分，见 applyLabelVisibility） */
const LABEL_PREFIX_MAP:Array<{key:string;prefix:string}>=[
  {key:'warehouse',prefix:'warehouse-'},
  {key:'customer',prefix:'cust-'},
  {key:'landing',prefix:'landing-'},
  {key:'rendezvous',prefix:'rendezvous-'},
];
/** 按当前标签图层开关，设置所有 Entity 的 label.show（只影响 title，不影响对象本身） */
function applyLabelVisibility(){
  const viewer=cesiumViewer;
  if(!viewer)return;
  // 车辆 Entity 无法从 id 前缀区分 UAV/UGV，按 store 中 vehicle_type 建立 id 集合
  const uavIds=new Set<string>();
  const ugvIds=new Set<string>();
  for(const v of simStore.vehicles){
    if(v.vehicle_type==='uav')uavIds.add(`vehicle-${v.id}`);
    else if(v.vehicle_type==='ugv')ugvIds.add(`vehicle-${v.id}`);
  }
  for(let i=0;i<viewer.entities.values.length;i++){
    const entity=viewer.entities.values[i];
    if(!entity.label)continue;
    const id=entity.id as string;
    let visible=true;
    if(uavIds.has(id))visible=labelLayers.uav;
    else if(ugvIds.has(id))visible=labelLayers.ugv;
    else{
      const hit=LABEL_PREFIX_MAP.find((m)=>id.startsWith(m.prefix));
      if(hit)visible=labelLayers[hit.key];
    }
    entity.label.show=new Cesium.ConstantProperty(visible);
  }
}
function onToggleLabelLayer(key:string){labelLayers[key]=!labelLayers[key]}

async function loadScenarios(){try{const res=await getScenarios({page:1,page_size:50});scenarioList.value=unwrapPaginatedItems<ScenarioPackage>(res.data)}catch{scenarioList.value=[]}}
async function loadScenarioObjects(){
  if(!selectedScenarioId.value||!cesiumViewer)return;
  try{const r=await getObjects(selectedScenarioId.value);const layers=unwrapResponse<ObjectsLayerData>(r.data);airspaceLayers.value=layers.airspace_layers||[];const count=renderScenarioObjects(cesiumViewer,layers);setRoadNetwork(buildRoadNetwork(layers.roads ?? []));applyLabelVisibility();if(count>0)ElMessage.success(`已加载 ${count} 个地图对象`)}
  catch(e){console.warn('[Console] 加载场景对象失败:',e)}
}
async function refreshAll(){if(!selectedScenarioId.value)return;loading.value=true;try{await Promise.all([loadScenarioObjects(),taskGenRef.value?.loadRefData()])}finally{loading.value=false}}
/** 加载当前场景启用的算法配置，返回其 id 列表 */
async function loadAlgorithmConfigs():Promise<string[]>{
  if(!selectedScenarioId.value){algorithmConfigs.value=[];return []}
  try{
    const cfgRes=await getAlgorithmConfigs(selectedScenarioId.value,true);
    const cfgs=unwrapResponse<AlgorithmConfig[]>(cfgRes.data);
    algorithmConfigs.value=cfgs;
    return cfgs.map((c)=>c.id);
  }catch(e){console.warn('[Console] 加载算法配置失败:',e);algorithmConfigs.value=[];return []}
}
/** vehicles / orders 由 TaskGenerator.loadRefData() 统一加载，tasks 来源是「生成任务」按钮或 tick 响应 */
function onScenarioChange(){if(!selectedScenarioId.value)return;simWs.disconnect();simStore.reset();refreshAll();loadAlgorithmConfigs()}

// 仿真控制
async function doPrepare(seed:number,stepSec:number,speedMultiplier:number,autoRun:boolean,safetyConfig?:Record<string,unknown>){
  try{
    if(!simStore.runId){
      const algorithmConfigIds=await loadAlgorithmConfigs();
      const r=await createRun(selectedScenarioId.value,{random_seed:seed,step_seconds:stepSec,speed_multiplier:speedMultiplier,auto_run:autoRun,algorithm_config_ids:algorithmConfigIds,config:safetyConfig});
      const run=unwrapResponse<SimulationRun>(r.data);
      if(!run.id){ElMessage.error('创建运行失败，未获取到 id');return}
      simStore.setRunId(run.id);
      runHistoryStore.addRun(run);
      const maps=(run.config as Record<string,unknown>).source_id_maps as Record<string,Record<string,string>>|undefined;
      sourceIdMaps.value=maps??null;
      if(algorithmConfigIds.length>0)ElMessage.success(`已加载 ${algorithmConfigIds.length} 个算法配置`)
    }
    await prepareRun(simStore.runId!);simStore.status='ready';ElMessage.success('仿真已就绪')
  }catch{/* 错误由拦截器显示 */}
}
async function doStart(){if(!simStore.runId)return;await startRun(simStore.runId!);simStore.status='running';simWs.connect(simStore.runId!);ElMessage.success('仿真已启动')}
async function doPause(){if(!simStore.runId)return;await pauseRun(simStore.runId!);simStore.status='paused';ElMessage.success('仿真已暂停')}
async function doStop(){if(!simStore.runId)return;await stopRun(simStore.runId!);simStore.status='completed';runHistoryStore.updateRun(simStore.runId,{status:'completed'});await loadRunResult();ElMessage.success('仿真已停止')}
async function doReset(){simWs.disconnect();simStore.reset();ElMessage.success('仿真已重置，可开始新一轮')}

async function doTick(){
  if(!simStore.runId||simStore.isTicking)return;
  simStore.setTicking(true);
  try{
    const r=await stepRun(simStore.runId!);
    const d=unwrapResponse<SimulationTickResult>(r.data);
    if(d.vehicles)simStore.setVehicles(d.vehicles);
    if(d.orders)simStore.setOrders(d.orders);
    if(d.tasks)simStore.setTasks(d.tasks);
    if(d.conflicts)simStore.setConflicts(d.conflicts);
    if(d.run){
      const run=d.run as Record<string,unknown>;
      if(run.simulation_time!=null)simStore.simulationTime=formatSimulationTime(Number(run.simulation_time));
      if(run.status)simStore.status=run.status as typeof simStore.status;
    }
    // 图表数据点统一由下方 watch(statusMetrics) 推进（自动/手动两种模式都生效）
  }catch(e){console.warn('[Step] 处理失败:',e)}finally{simStore.setTicking(false)}
}
async function loadRunResult(){
  if(!simStore.runId)return;
  try{
    const r=await getRunResult(simStore.runId);
    const d=unwrapResponse<SimulationResult>(r.data);
    if(d.metrics&&Array.isArray(d.metrics)){simStore.handleMetricsMessage(d.metrics)}
    if(d.events&&Array.isArray(d.events)){simStore.events=d.events.slice(-500)}
  }catch(e){console.warn('[Results] 加载失败:',e)}
}
// ===== 相机快捷视角 =====
function getSceneCenter():{lon:number;lat:number}{
  const vs=simStore.vehicles;
  if(vs.length>0&&vs[0].position){return{lon:vs[0].position.lon,lat:vs[0].position.lat}}
  if(selectedScenarioId.value){return{lon:116.3974,lat:39.9093}}
  return{lon:116.3974,lat:39.9093}
}
function cameraTopView(){
  if(!cesiumViewer)return;
  const c=getSceneCenter();
  cesiumViewer.camera.flyTo({destination:Cesium.Cartesian3.fromDegrees(c.lon,c.lat,5000),orientation:{heading:0,pitch:Cesium.Math.toRadians(-90),roll:0},duration:1.2});
}
function cameraSideView(){
  if(!cesiumViewer)return;
  const c=getSceneCenter();
  cesiumViewer.camera.flyTo({destination:Cesium.Cartesian3.fromDegrees(c.lon-0.01,c.lat,1500),orientation:{heading:Cesium.Math.toRadians(90),pitch:Cesium.Math.toRadians(-20),roll:0},duration:1.2});
}
function cameraFollowUAV(){
  if(!cesiumViewer||!simStore.vehicles.length)return;
  const uav=simStore.vehicles.find((v:Vehicle)=>v.vehicle_type==='uav'&&v.position);
  if(!uav?.position){ElMessage.info('没有可跟随的 UAV');return}
  const p=uav.position;
  cesiumViewer.camera.flyTo({destination:Cesium.Cartesian3.fromDegrees(p.lon,p.lat,(p.altitude_m??50)+300),orientation:{heading:Cesium.Math.toRadians(0),pitch:Cesium.Math.toRadians(-30),roll:0},duration:1.2});
}

// ECharts
const chartTimes=ref<string[]>([]);const chartUav=ref<number[]>([]);const chartUgv=ref<number[]>([]);let tickCount=0;
function updateChart(){
  if(!lineChart)return;
  lineChart.setOption({
    xAxis:{type:'category',data:chartTimes.value},
    series:[{name:'活跃 UAV',type:'line',data:chartUav.value,smooth:true,itemStyle:{color:'#409EFF'}},{name:'活跃 UGV',type:'line',data:chartUgv.value,smooth:true,itemStyle:{color:'#67C23A'}}],
  });
}
function pushChartPoint(){
  tickCount++;
  chartTimes.value.push(`T${tickCount}`);
  chartUav.value.push(simStore.statusMetrics.active_uav_count);
  chartUgv.value.push(simStore.statusMetrics.active_ugv_count);
  if(chartTimes.value.length>50){chartTimes.value.shift();chartUav.value.shift();chartUgv.value.shift()}
  updateChart();
}
// 实体数组（vehicles/orders/tasks）每次 tick 都会整体重赋值，statusMetrics 随之重新计算。
// 用浅层 watch 监听其引用变化，自动运行(WebSocket)与手动单步(tick)两种模式都能推进配送趋势图。
watch(() => simStore.statusMetrics, pushChartPoint);
// 标签图层开关切换 / 车辆集合变化时重新应用标签显隐（新车辆需按当前开关状态设置）
watch(labelLayers, applyLabelVisibility);
watch(() => simStore.vehicles, applyLabelVisibility);
onMounted(()=>{
  loadScenarios();
  nextTick(()=>{
    if(lineChartRef.value){lineChart=echarts.init(lineChartRef.value);lineChart.setOption({tooltip:{trigger:'axis'},xAxis:{type:'category',data:[]},yAxis:{type:'value',name:'活跃数'},series:[{name:'活跃 UAV',type:'line',data:[],smooth:true,itemStyle:{color:'#409EFF'}},{name:'活跃 UGV',type:'line',data:[],smooth:true,itemStyle:{color:'#67C23A'}}],legend:{textStyle:{color:'#606266'},top:0},grid:{left:50,right:20,top:40,bottom:30}});}});
});
onUnmounted(()=>{lineChart?.dispose();simWs.disconnect();simStore.reset()});
</script>

<style scoped>
.console-page{display:flex;flex-direction:column;height:100%;overflow:hidden}
.top-bar{display:flex;flex-direction:column;gap:8px;padding:8px 16px;background:#e8f4fd;border-bottom:1px solid #d4e8f5;flex-shrink:0}
.bar-row{display:flex;align-items:center;gap:10px}
.main-area{display:flex;flex:1;overflow:hidden}
.map-panel{flex:1;min-width:0;position:relative}
.coord-overlay{position:absolute;bottom:8px;left:8px;font-size:11px;font-family:monospace;color:#fff;background:rgba(0,0,0,.6);padding:2px 8px;border-radius:4px}
.map-layer-toggles{position:absolute;top:8px;right:8px;display:flex;gap:6px;z-index:10;flex-wrap:wrap;max-width:calc(100% - 120px)}
.label-layer-wrap{position:absolute;top:8px;left:8px;z-index:10}
.camera-shortcuts{position:absolute;bottom:40px;right:8px;display:flex;flex-direction:column;gap:4px;z-index:10}
.side-panel{width:360px;flex-shrink:0;display:flex;flex-direction:column;background:#f5f7fa;overflow-y:auto;padding:10px;gap:10px}
.panel-section{background:#fff;border:1px solid #e8e8e8;border-radius:6px;padding:10px}
.panel-section h4{margin:0 0 8px;font-size:14px;color:#303133}
.chart-box{width:100%;height:180px}
.algo-config-list{display:flex;flex-direction:column;gap:6px}
.algo-config-item{display:flex;align-items:center;gap:8px}
.algo-config-name{font-size:13px;color:#303133}
</style>
