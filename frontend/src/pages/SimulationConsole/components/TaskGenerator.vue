<template>
  <div class="task-generator">
    <div class="gen-header">
      <h4>任务配置</h4>
      <el-button type="primary" size="small" :loading="generating" :disabled="!scenarioId" @click="doGenerate">生成任务</el-button>
    </div>
    <div class="gen-options">
      <div class="opt-row"><span class="opt-label">配送模式:</span>
        <el-radio-group v-model="mode" size="small">
          <el-radio value="direct">直接配送</el-radio>
          <el-radio value="auto">自动选择</el-radio>
          <el-radio value="ugv_first">UGV先行</el-radio>
          <el-radio value="uav_first">UAV先行</el-radio>
        </el-radio-group>
      </div>
      <div class="opt-row"><span class="opt-label">分配策略:</span>
        <el-radio-group v-model="strategy" size="small">
          <el-radio value="nearest">最近优先</el-radio>
          <el-radio value="minimum_eta">最小ETA</el-radio>
        </el-radio-group>
      </div>
      <div class="opt-row" v-if="mode==='ugv_first'||mode==='uav_first'||mode==='auto'"><span class="opt-label">交接点:</span>
        <el-select v-model="handoffPointId" size="small" style="width:180px" clearable placeholder="自动选择">
          <el-option v-for="rp in rendezvousPoints" :key="rp.id" :label="rp.name" :value="rp.id" />
        </el-select>
      </div>
      <div class="opt-row"><span class="opt-label">每车最大任务:</span>
        <el-input-number v-model="maxTasks" :min="1" :max="20" size="small" style="width:100px" />
      </div>
    </div>
    <!-- 任务列表 -->
    <div v-if="taskGroups.length" class="task-list">
      <h5>任务列表 <el-tag size="small">{{tasks.length}} 个任务</el-tag></h5>
      <div v-for="grp in taskGroups" :key="grp.orderId" class="task-group">
        <div class="tg-header">{{getOrderInfo(grp.orderId)}} <el-tag size="small" :type="getOrderStatusTag(grp.orderId)">{{getOrderStatus(grp.orderId)}}</el-tag></div>
        <div v-for="t in grp.tasks" :key="t.id" class="task-item">
          <span class="ti-seq">{{t.sequence}}.</span>
          <el-tag size="small" :type="taskKindType(t.kind)">{{taskKindLabel(t.kind)}}</el-tag>
          <span class="ti-vehicle">{{t.vehicle_id ? getVehicleName(t.vehicle_id) : '待交接'}}</span>
          <el-tag size="small" :type="taskStatusType(t.status)">{{taskStatusLabel(t.status)}}</el-tag>
          <el-button size="small" link type="primary" @click.stop="openTaskDetail(t)">详情</el-button>
        </div>
      </div>
    </div>
    <div v-else-if="scenarioId" class="no-tasks">
      <template v-if="generating">正在生成...</template>
      <template v-else>
        暂无任务，请点击"生成任务"
        <div class="diag-info">
          <el-tag size="small" type="warning">{{vehicles.length}} 辆车</el-tag>
          <el-tag size="small" type="info">{{orders.length}} 个订单</el-tag>
          <el-tag v-if="pendingCount>0" size="small" type="primary">{{pendingCount}} 个待处理</el-tag>
          <el-tag v-if="vehicles.length===0||orders.length===0" size="small" type="danger">请先在运力/订单管理中创建数据</el-tag>
        </div>
      </template>
    </div>
    <div v-else class="no-tasks">请先选择场景</div>

    <!-- 任务详情弹窗 -->
    <el-dialog v-model="detailVisible" title="任务详情" width="680px" destroy-on-close :close-on-click-modal="false">
      <div v-if="detailTask">
        <div v-if="detailTask.status==='failed'" class="fail-block">
          <el-alert
            :title="failureCauses.length ? '运送失败' : '运送失败（原因未记录）'"
            type="error"
            :closable="false"
            show-icon
          />
          <div v-for="(c, i) in failureCauses" :key="i" class="fail-cause">
            <el-tag size="small" :type="c.level === 'root' ? 'danger' : 'warning'">
              {{ c.level === 'root' ? '根本原因' : '直接原因' }}
            </el-tag>
            <span class="fail-cause-label">{{ c.label }}</span>
          </div>
        </div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="任务 ID" :span="2"><span class="mono">{{detailTask.id}}</span></el-descriptions-item>
          <el-descriptions-item label="类型">{{taskKindLabel(detailTask.kind)}}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag size="small" :type="taskStatusType(detailTask.status)">{{taskStatusLabel(detailTask.status)}}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="序号">{{detailTask.sequence}}</el-descriptions-item>
          <el-descriptions-item label="分配车辆">{{detailTask.vehicle_id ? getVehicleName(detailTask.vehicle_id) : '—'}}</el-descriptions-item>
          <el-descriptions-item label="订单 ID" :span="2"><span class="mono">{{detailTask.order_id}}</span></el-descriptions-item>
          <el-descriptions-item label="前置任务">{{detailTask.predecessor_id || '—'}}</el-descriptions-item>
          <el-descriptions-item label="交接点">{{detailTask.handoff_point_id || '—'}}</el-descriptions-item>
          <el-descriptions-item label="货物归属" :span="2">{{detailTask.cargo_owner_id || '—'}}</el-descriptions-item>
        </el-descriptions>
      </div>
      <template #footer>
        <el-button @click="detailVisible=false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { ElMessage } from 'element-plus';
import { generateTasks as apiGenerateTasks, getTasks, getOrders, getVehicles, getObjects, getEventLog } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { useSimulationStore } from '@stores/index';
import type { DeliveryTask, Vehicle, Order, MapObject, RunEventLogPage, ObjectsLayerData } from '@/types/index';

const props = defineProps<{ scenarioId: string }>();
const simStore = useSimulationStore();

const generating=ref(false);const mode=ref<'auto'|'direct'|'ugv_first'|'uav_first'>('direct');
const strategy=ref<'nearest'|'minimum_eta'>('nearest');
const handoffPointId=ref('');
const maxTasks=ref(1);
const rendezvousPoints=ref<MapObject[]>([]);

const tasks=computed(()=>simStore.tasks);
const vehicles=computed(()=>simStore.vehicles);
const orders=computed(()=>simStore.orders);

const taskGroups=computed(()=>{
  const map=new Map<string,DeliveryTask[]>();
  for(const t of tasks.value){const arr=map.get(t.order_id)||[];arr.push(t);map.set(t.order_id,arr)}
  return Array.from(map.entries()).map(([orderId,ts])=>{
    ts.sort((a,b)=>a.sequence-b.sequence);
    return{orderId,tasks:ts};
  });
});
const pendingCount=computed(()=>orders.value.filter(o=>o.status==='pending').length);

function getVehicleName(id:string):string{const v=vehicles.value.find(x=>x.id===id);return v?.name||id.slice(0,8)}
function getOrderInfo(id:string):string{const o=orders.value.find(x=>x.id===id);return o?`${o.id.slice(0,10)}... (${o.demand}kg)`:`订单 ${id.slice(0,8)}`}
function getOrderStatus(id:string):string{const o=orders.value.find(x=>x.id===id);return o?.status||'?'}
function getOrderStatusTag(id:string):string{const s=getOrderStatus(id);const m:Record<string,string>={pending:'info',assigned:'warning',in_transit:'primary',completed:'success',failed:'danger'};return m[s]||'info'}
function taskKindType(k:string):string{const m:Record<string,string>={pickup:'primary',air_delivery:'warning',ground_delivery:'warning',handoff:'success',return:'info'};return m[k]||'info'}
function taskKindLabel(k:string):string{const m:Record<string,string>={pickup:'取货',air_delivery:'空运',ground_delivery:'陆运',handoff:'交接',return:'返航'};return m[k]||k}
function taskStatusType(s:string):string{const m:Record<string,string>={pending:'info',in_progress:'warning',waiting:'warning',completed:'success',failed:'danger'};return m[s]||'info'}
function taskStatusLabel(s:string):string{const m:Record<string,string>={pending:'待执行',in_progress:'执行中',waiting:'等待中',completed:'已完成',failed:'失败'};return m[s]||s}

async function loadRefData(){
  const scenarioId=props.scenarioId;
  if(!scenarioId)return;
  try{
    const[oRes,vRes,objRes]=await Promise.all([getOrders(scenarioId),getVehicles(scenarioId),getObjects(scenarioId)]);
    // 请求期间场景被切走/清空：数据已过期，写进 store 会让地图上重新冒出上一个场景的车辆
    if(props.scenarioId!==scenarioId)return;
    simStore.setOrders(unwrapResponse<Order[]>(oRes.data)||[]);
    simStore.setVehicles(unwrapResponse<Vehicle[]>(vRes.data)||[]);
    const objs=unwrapResponse<ObjectsLayerData>(objRes.data);rendezvousPoints.value=objs.rendezvous_points||[];
  }catch(e){console.warn('[TaskGenerator] 加载参考数据失败:',e)}
}

async function doGenerate(){
  if(!props.scenarioId)return;
  generating.value=true;
  try{
    await apiGenerateTasks(props.scenarioId,{mode:mode.value,strategy:strategy.value,handoff_point_id:handoffPointId.value||undefined,max_tasks_per_vehicle:maxTasks.value});
    const[tRes,oRes,vRes]=await Promise.all([getTasks(props.scenarioId),getOrders(props.scenarioId),getVehicles(props.scenarioId)]);
    const newTasks=unwrapResponse<DeliveryTask[]>(tRes.data)||[];
    const newOrders=unwrapResponse<Order[]>(oRes.data)||[];
    const newVehicles=unwrapResponse<Vehicle[]>(vRes.data)||[];
    simStore.setTasks(newTasks);simStore.setOrders(newOrders);simStore.setVehicles(newVehicles);
    if(newTasks.length===0){ElMessage.warning(`未生成任何任务——${newVehicles.length}辆车, ${newOrders.length}个订单, ${newOrders.filter((o:Order)=>o.status==='pending').length}个待处理`)}
    else{ElMessage.success(`已生成 ${newTasks.length} 个任务`)}
  }catch{/* 错误由 axios 拦截器统一显示 */}finally{generating.value=false}
}

// ===== 任务详情 =====
interface FailureCause {
  level: 'root' | 'direct';
  label: string;
}

const detailVisible=ref(false);
const detailTask=ref<DeliveryTask|null>(null);
const failureCauses=ref<FailureCause[]>([]);

function reasonLabel(r:string):string{
  const m:Record<string,string>={
    'assigned vehicle unavailable':'分配车辆不可用',
    'no replacement vehicle':'无可用替补车辆',
    'destination unavailable':'目标点不可用',
    'no usable altitude layer':'无可用高度层',
    'no legal layer transition after replan limit':'多次重规划后仍无合法高度层转换',
    'no safe route after replan limit':'多次重规划后仍无安全路线',
  };
  if(m[r])return m[r];
  if(r.startsWith('layer ')&&r.endsWith(' rejected route'))return '高度层方向或速度规则拒绝该路线';
  return r;
}

function buildFailureCauses(events:RunEventLogPage['items'], task:DeliveryTask):FailureCause[]{
  const causes:FailureCause[]=[];
  const faultVehicle=task.vehicle_id?getVehicleName(task.vehicle_id):'车辆';
  // 根因：导致车辆故障的安全违规（去重，排除车辆间安全距离冲突）
  const rootSeen=new Set<string>();
  for(const e of events){
    if(e.event_type!=='safety.violation')continue;
    const code=String(e.payload?.code??'');
    if((code==='BUILDING_COLLISION'||code==='NO_FLY_ZONE')&&!rootSeen.has(code)){
      rootSeen.add(code);
      causes.push({
        level:'root',
        label:code==='BUILDING_COLLISION'
          ?`${faultVehicle} 的路线穿过建筑，被安全检查判定违规并触发车辆故障`
          :`${faultVehicle} 的路线进入禁飞区，被安全检查判定违规并触发车辆故障`,
      });
    }
  }
  // 直接原因：任务失败原因
  for(const e of events){
    if(e.event_type!=='task.failed')continue;
    const reason=e.payload?.reason!=null?String(e.payload.reason):'';
    causes.push({level:'direct',label:reasonLabel(reason)||'未知原因'});
  }
  return causes;
}

async function openTaskDetail(t:DeliveryTask){
  detailTask.value=t;
  failureCauses.value=[];
  detailVisible.value=true;
  if(t.status==='failed'&&simStore.runId){
    try{
      // 任务相关事件（含 task.failed）
      const taskRes=await getEventLog(simStore.runId,{entity_id:t.id,limit:200});
      const taskPage=unwrapResponse<RunEventLogPage>(taskRes.data);
      const events:RunEventLogPage['items']=[...(taskPage.items||[])];
      // 车辆相关事件（含 safety.violation），通过 vehicle_id 关联
      if(t.vehicle_id){
        const vehRes=await getEventLog(simStore.runId,{entity_id:t.vehicle_id,limit:200});
        const vehPage=unwrapResponse<RunEventLogPage>(vehRes.data);
        const seen=new Set(events.map((e)=>e.id));
        for(const e of vehPage.items||[]){if(!seen.has(e.id)){seen.add(e.id);events.push(e)}}
      }
      failureCauses.value=buildFailureCauses(events,t);
    }catch(e){console.warn('[TaskDetail] 加载事件日志失败:',e)}
  }
}

defineExpose({loadRefData});
</script>

<style scoped>
.task-generator{padding:8px 0}
.gen-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.gen-header h4{margin:0;font-size:14px}
.gen-options{display:flex;flex-direction:column;gap:6px;margin-bottom:12px;font-size:13px}
.opt-row{display:flex;align-items:center;gap:8px}
.opt-label{color:#606266;min-width:70px}
.task-list{margin-top:8px}
.task-list h5{margin:0 0 6px;font-size:13px;display:flex;align-items:center;gap:6px}
.task-group{margin-bottom:8px;border:1px solid #e8e8e8;border-radius:4px;overflow:hidden}
.tg-header{padding:4px 10px;background:#f5f7fa;font-size:12px;font-weight:600;display:flex;align-items:center;gap:6px;justify-content:space-between}
.task-item{padding:3px 10px;display:flex;align-items:center;gap:6px;font-size:12px;border-top:1px solid #f5f5f5}
.ti-seq{font-weight:700;color:#409EFF;width:18px}
.ti-vehicle{color:#909399;font-family:monospace}
.no-tasks{text-align:center;color:#909399;font-size:13px;padding:16px}
/* 任务详情弹窗 */
.fail-block{margin-bottom:12px}
.fail-cause{display:flex;align-items:flex-start;gap:8px;padding:4px 0;font-size:13px}
.fail-cause-label{color:#303133;line-height:1.5}
.mono{font-family:monospace;font-size:12px;color:#606266;word-break:break-all}
</style>
