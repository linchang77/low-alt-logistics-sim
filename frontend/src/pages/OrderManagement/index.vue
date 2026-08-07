<template>
  <div class="order-mgmt-page">
    <!-- 顶部工具栏 -->
    <div class="top-bar">
      <div class="bar-left">
        <el-select v-model="selectedScenarioId" placeholder="选择场景..." size="small" style="width:200px" clearable @change="onScenarioChange">
          <el-option v-for="s in scenarioList" :key="s.id" :label="s.name" :value="s.id" />
        </el-select>
        <el-tag v-if="!selectedScenarioId" size="small" type="info">请先选择场景</el-tag>
        <el-button type="primary" size="small" :disabled="!selectedScenarioId" @click="openCreate">
          <el-icon><Plus /></el-icon>新增订单
        </el-button>
        <el-button size="small" :disabled="!selectedScenarioId" @click="loadOrders" :loading="loading">
          <el-icon><Refresh /></el-icon>刷新
        </el-button>
      </div>
      <div class="bar-right">
        <el-select v-model="filterStatus" size="small" style="width:120px" clearable placeholder="全部状态">
          <el-option v-for="s in statusOptions" :key="s.value" :label="s.label" :value="s.value" />
        </el-select>
      </div>
    </div>

    <!-- 订单表格 -->
    <el-table :data="filteredOrders" style="width:100%" size="small" stripe border v-loading="loading" max-height="calc(100vh - 160px)">
      <el-table-column prop="id" label="订单号" width="160">
        <template #default="{row}"><span class="order-id">{{row.id?.slice(0,12)}}...</span></template>
      </el-table-column>
      <el-table-column label="客户点" min-width="130">
        <template #default="{row}">{{getCustomerName(row.customer_object_id)}}</template>
      </el-table-column>
      <el-table-column label="需求" width="80" align="center">
        <template #default="{row}">{{row.demand}}kg</template>
      </el-table-column>
      <el-table-column label="时间窗" min-width="170" align="center">
        <template #default="{row}">
          <span v-if="row.time_window_start">{{fmtTime(row.time_window_start)}} – {{fmtTime(row.time_window_end)}}</span>
          <span v-else class="na">—</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100" align="center">
        <template #default="{row}"><el-tag :type="orderStatusType(row.status)" size="small">{{orderStatusLabel(row.status)}}</el-tag></template>
      </el-table-column>
      <el-table-column label="配送模式" width="100" align="center">
        <template #default="{row}">{{modeLabel(row.properties?.delivery_mode)}}</template>
      </el-table-column>
      <el-table-column label="分配车辆" min-width="100">
        <template #default="{row}">{{row.assigned_vehicle_id?.slice(0,12)||(row.properties?.assigned_vehicle_id?.slice(0,12))||'—'}}</template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{row}"><el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button><el-popconfirm title="确定删除此订单？" @confirm="doDelete(row.id)"><template #reference><el-button size="small" link type="danger">删除</el-button></template></el-popconfirm></template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && filteredOrders.length===0 && selectedScenarioId" description="暂无订单数据" />

    <!-- 新增/编辑对话框 -->
    <el-dialog v-model="dialogVisible" :title="isEditing?'编辑订单':'新增订单'" width="520px" destroy-on-close :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="客户点" prop="customer_object_id">
          <el-select v-model="form.customer_object_id" style="width:100%" placeholder="选择客户点"><el-option v-for="c in customers" :key="c.id" :label="`${c.name} (${c.properties?.code||c.id.slice(0,6)})`" :value="c.id" /></el-select>
        </el-form-item>
        <el-form-item label="需求量" prop="demand"><el-input-number v-model="form.demand" :min="0.1" :step="0.5" style="width:180px" /><span class="uh">kg</span></el-form-item>
        <el-form-item label="优先级"><el-select v-model="form.priority" style="width:150px" clearable><el-option v-for="p in priorities" :key="p.value" :label="p.label" :value="p.value" /></el-select></el-form-item>
        <el-form-item label="时间窗开始"><el-date-picker v-model="form.time_window_start" type="datetime" placeholder="选择开始时间" style="width:220px" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        <el-form-item label="时间窗结束"><el-date-picker v-model="form.time_window_end" type="datetime" placeholder="选择结束时间" style="width:220px" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        <el-form-item label="可用时间"><el-input-number v-model="form.available_at_s" :min="0" :step="1" style="width:180px" /><span class="uh">仿真秒数后可用</span></el-form-item>
        <el-form-item label="截止时间"><el-input-number v-model="form.deadline_s" :min="0" :step="1" style="width:180px" /><span class="uh">最晚完成秒数</span></el-form-item>
      </el-form>
      <template #footer><el-button @click="dialogVisible=false">取消</el-button><el-button type="primary" :loading="saving" @click="doSave">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus, Refresh } from '@element-plus/icons-vue';
import { getScenarios, getOrders, createOrder, updateOrder, deleteOrder, getObjects } from '@/api/index';
import { unwrapPaginatedItems, unwrapResponse } from '@/utils/api';
import type { ScenarioPackage, Order, MapObject } from '@/types/index';
import type { FormInstance, FormRules } from 'element-plus';

const selectedScenarioId=ref('');const scenarioList=ref<ScenarioPackage[]>([]);
const orders=ref<Order[]>([]);const loading=ref(false);const saving=ref(false);
const filterStatus=ref('');const dialogVisible=ref(false);const isEditing=ref(false);
const editingId=ref<string|null>(null);const formRef=ref<FormInstance>();
const customers=ref<MapObject[]>([]);

const statusOptions=[{value:'pending',label:'待处理'},{value:'assigned',label:'已分配'},{value:'picking',label:'取货中'},{value:'in_transit',label:'配送中'},{value:'delivered',label:'已完成'},{value:'failed',label:'失败'},{value:'cancelled',label:'已取消'}];
const priorities=[{value:'low',label:'低'},{value:'normal',label:'普通'},{value:'high',label:'高'},{value:'urgent',label:'紧急'}];

interface OForm{customer_object_id:string;demand:number;priority:string;time_window_start:string;time_window_end:string;available_at_s:number;deadline_s:number}
const form=ref<OForm>({customer_object_id:'',demand:2.5,priority:'normal',time_window_start:'',time_window_end:'',available_at_s:0,deadline_s:0});
const rules:FormRules<OForm>={customer_object_id:[{required:true,message:'请选择客户点',trigger:'change'}],demand:[{required:true,message:'请输入需求量',trigger:'blur'}]};

const filteredOrders=computed(()=>filterStatus.value?orders.value.filter(o=>o.status===filterStatus.value):orders.value);

function orderStatusType(s:string):string{const m:Record<string,string>={pending:'info',assigned:'warning',picking:'primary',in_transit:'primary',delivered:'success',failed:'danger',cancelled:'info'};return m[s]||'info'}
function orderStatusLabel(s:string):string{const o=statusOptions.find(x=>x.value===s);return o?.label||s}
function modeLabel(m?:string):string{const d:Record<string,string>={direct:'直接配送',ugv_first:'UGV先行',uav_first:'UAV先行'};return d[m||'']||'—'}
function getCustomerName(id:string):string{const c=customers.value.find(x=>x.id===id);return c?.name||id?.slice(0,10)||'—'}
function fmtTime(t?:string):string{return t?new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'—'}

async function loadScenarios(){try{const res=await getScenarios({page:1,page_size:50});scenarioList.value=unwrapPaginatedItems<ScenarioPackage>(res.data)}catch{scenarioList.value=[]}}
async function loadOrders(){if(!selectedScenarioId.value){orders.value=[];return};loading.value=true;try{const[r1,r2]=await Promise.all([getOrders(selectedScenarioId.value),getObjects(selectedScenarioId.value)]);orders.value=unwrapResponse<Order[]>(r1.data)||[];const objs=unwrapResponse(r2.data);customers.value=objs.customers||[]}catch(e){console.warn('[OrderMgmt] 加载失败:',e);orders.value=[]}finally{loading.value=false}}
function onScenarioChange(){loadOrders()}
watch(()=>selectedScenarioId.value,()=>{if(selectedScenarioId.value)loadOrders()});

function openCreate(){isEditing.value=false;editingId.value=null;form.value={customer_object_id:'',demand:2.5,priority:'normal',time_window_start:'',time_window_end:'',available_at_s:0,deadline_s:0};dialogVisible.value=true}
function openEdit(row:Order){isEditing.value=true;editingId.value=row.id;const p=row.properties||{};form.value={customer_object_id:row.customer_object_id,demand:row.demand,priority:row.priority||'normal',time_window_start:row.time_window_start||'',time_window_end:row.time_window_end||'',available_at_s:p.available_at_s||0,deadline_s:p.deadline_s||0};dialogVisible.value=true}

async function doSave(){
  const valid=await formRef.value?.validate().catch(()=>false);if(!valid)return;
  if(form.value.time_window_start&&form.value.time_window_end&&new Date(form.value.time_window_end)<=new Date(form.value.time_window_start)){ElMessage.warning('时间窗结束必须晚于开始');return}
  saving.value=true;
  try{
    const props:Record<string,unknown>={};
    if(form.value.available_at_s>0)props.available_at_s=form.value.available_at_s;
    if(form.value.deadline_s>0)props.deadline_s=form.value.deadline_s;
    const body:Record<string,unknown>={customer_object_id:form.value.customer_object_id,demand:form.value.demand};
    if(form.value.priority)body.priority=form.value.priority;
    if(form.value.time_window_start)body.time_window_start=form.value.time_window_start;
    if(form.value.time_window_end)body.time_window_end=form.value.time_window_end;
    if(Object.keys(props).length>0)body.properties=props;
    if(isEditing.value&&editingId.value){await updateOrder(selectedScenarioId.value,editingId.value,body);ElMessage.success('订单已更新')}
    else{await createOrder(selectedScenarioId.value,body);ElMessage.success('订单已创建')}
    dialogVisible.value=false;await loadOrders();
  }catch{}finally{saving.value=false}
}
async function doDelete(id:string){try{await deleteOrder(selectedScenarioId.value,id);ElMessage.success('已删除');await loadOrders()}catch{}}

loadScenarios();
</script>

<style scoped>
.order-mgmt-page{display:flex;flex-direction:column;height:100%;overflow:hidden;padding:12px;gap:12px}
.top-bar{display:flex;justify-content:space-between;align-items:center}
.bar-left,.bar-right{display:flex;align-items:center;gap:8px}
.order-id{font-family:monospace;font-size:12px;color:#909399}
.uh{margin-left:6px;font-size:12px;color:#909399}
.na{color:#c0c4cc}
</style>
