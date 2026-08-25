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
        <el-button size="small" :disabled="!selectedScenarioId" @click="openBatchGenerate">
          <el-icon><MagicStick /></el-icon>批量生成
        </el-button>
        <el-button size="small" :disabled="!selectedScenarioId" @click="openBatchImport">
          <el-icon><Upload /></el-icon>批量导入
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

    <!-- 批量生成对话框 -->
    <el-dialog v-model="batchGenVisible" title="批量生成订单" width="560px" destroy-on-close :close-on-click-modal="false">
      <el-form ref="batchGenFormRef" :model="batchGenForm" :rules="batchGenRules" label-width="110px">
        <el-form-item label="生成数量" prop="count">
          <el-input-number v-model="batchGenForm.count" :min="1" :max="200" :step="1" style="width:180px" />
          <span class="uh">个订单</span>
        </el-form-item>
        <el-form-item label="需求重量范围" prop="demandMax">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <el-input-number v-model="batchGenForm.demandMin" :min="0.1" :step="0.5" style="width:130px" controls-position="right" />
            <span>—</span>
            <el-input-number v-model="batchGenForm.demandMax" :min="0.1" :step="0.5" style="width:130px" controls-position="right" />
            <span class="uh">kg</span>
          </span>
        </el-form-item>
        <el-form-item label="优先级分布">
          <el-checkbox-group v-model="batchGenForm.priorities" size="small">
            <el-checkbox v-for="p in priorities" :key="p.value" :label="p.value">{{p.label}}</el-checkbox>
          </el-checkbox-group>
          <div style="font-size:11px;color:#909399;margin-top:2px">勾选后随机分配，不勾选则全部为"普通"</div>
        </el-form-item>
        <el-form-item label="时间窗范围" prop="timeWindowDays">
          <span style="display:inline-flex;align-items:center;gap:6px">
            未来
            <el-input-number v-model="batchGenForm.timeWindowDays" :min="1" :max="30" :step="1" style="width:100px" controls-position="right" />
            <span class="uh">天内随机</span>
          </span>
        </el-form-item>
        <el-form-item label="时间窗时长">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <el-input-number v-model="batchGenForm.timeWindowHours" :min="1" :max="24" :step="1" style="width:100px" controls-position="right" />
            <span class="uh">小时窗口</span>
          </span>
        </el-form-item>
      </el-form>
      <div v-if="batchGenResult" class="batch-result" :class="{ 'has-error': batchGenResult.failed>0 }">
        <div class="result-summary">
          <span class="result-ok">✅ 成功 {{ batchGenResult.succeeded }} 个</span>
          <span v-if="batchGenResult.failed>0" class="result-err">❌ 失败 {{ batchGenResult.failed }} 个</span>
        </div>
        <div v-if="batchGenResult.errors.length>0" class="result-error-list">
          <div v-for="(e,i) in batchGenResult.errors.slice(0,10)" :key="i" class="err-item">#{{i+1}} {{e}}</div>
          <div v-if="batchGenResult.errors.length>10" style="font-size:12px;color:#909399">…还有 {{batchGenResult.errors.length-10}} 条错误</div>
        </div>
      </div>
      <template #footer>
        <el-button @click="batchGenVisible=false">关闭</el-button>
        <el-button type="primary" :loading="batchGenLoading" @click="doBatchGenerate">
          {{ batchGenLoading ? `正在生成 ${batchGenForm.count} 个订单...` : '开始生成' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 批量导入对话框 -->
    <el-dialog v-model="batchImportVisible" title="批量导入订单" width="640px" destroy-on-close :close-on-click-modal="false">
      <div v-if="!importPreview" class="import-step-1">
        <el-alert title="支持 CSV 格式" type="info" :closable="false" show-icon style="margin-bottom:16px">
          <template #default>
            CSV 文件需包含以下列：<code>customer_object_id</code>（客户点ID）、<code>demand</code>（需求量kg）、<code>time_window_start</code>、<code>time_window_end</code>（ISO格式）、<code>priority</code>（可选）
          </template>
        </el-alert>
        <el-upload
          ref="uploadRef"
          drag
          :auto-upload="false"
          :limit="1"
          accept=".csv"
          :on-change="handleFileChange"
          :on-remove="handleFileRemove"
          :file-list="fileList"
        >
          <el-icon style="font-size:40px"><UploadFilled /></el-icon>
          <div class="el-upload__text">拖拽 CSV 文件到此处，或<em>点击上传</em></div>
        </el-upload>
        <div style="margin-top:12px;display:flex;justify-content:flex-end">
          <el-button type="primary" :disabled="!pendingFile" :loading="importPreviewLoading" @click="doPreviewImport">
            开始预览校验
          </el-button>
        </div>
      </div>
      <div v-else class="import-step-2">
        <div class="preview-header">
          <span class="preview-title">📋 预览结果</span>
          <el-tag :type="importPreview.valid ? 'success' : 'danger'" size="small">{{importPreview.valid?'校验通过':'存在错误'}}</el-tag>
        </div>
        <div class="preview-counts">
          <div class="count-item"><span class="count-num">{{importPreview.counts?.orders??importPreview.counts?.total??0}}</span><span class="count-label">有效订单</span></div>
          <div class="count-item has-err"><span class="count-num">{{importPreview.errors?.length??0}}</span><span class="count-label">错误行</span></div>
        </div>
        <div v-if="importPreview.errors?.length>0" class="preview-errors">
          <div style="font-weight:600;margin-bottom:6px;font-size:13px">错误详情：</div>
          <div v-for="(e,i) in importPreview.errors.slice(0,15)" :key="i" class="err-row">
            <span class="err-row-n">第{{e.row+1}}行</span>
            <span class="err-row-f">{{e.field}}</span>
            <span class="err-row-m">{{e.message}}</span>
          </div>
          <div v-if="importPreview.errors.length>15" style="font-size:12px;color:#909399">…还有 {{importPreview.errors.length-15}} 条错误</div>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px">
          <el-button @click="resetImport">重新选择</el-button>
          <el-button type="primary" :disabled="!importPreview.valid" :loading="importConfirmLoading" @click="doConfirmImport">
            确认导入
          </el-button>
        </div>
      </div>
    </el-dialog>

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
import { Plus, Refresh, MagicStick, Upload, UploadFilled } from '@element-plus/icons-vue';
import { getScenarios, getOrders, createOrder, updateOrder, deleteOrder, getObjects } from '@/api/index';
import { previewImport, confirmImport } from '@/api/imports';
import { unwrapPaginatedItems, unwrapResponse } from '@/utils/api';
import type { ScenarioPackage, Order, MapObject, ImportPreviewResponse } from '@/types/index';
import type { FormInstance, FormRules, UploadFile } from 'element-plus';

const selectedScenarioId=ref('');const scenarioList=ref<ScenarioPackage[]>([]);
const orders=ref<Order[]>([]);const loading=ref(false);const saving=ref(false);
const filterStatus=ref('');const dialogVisible=ref(false);const isEditing=ref(false);
const editingId=ref<string|null>(null);const formRef=ref<FormInstance>();
const customers=ref<MapObject[]>([]);

const statusOptions=[{value:'pending',label:'待处理'},{value:'assigned',label:'已分配'},{value:'in_transit',label:'配送中'},{value:'completed',label:'已完成'},{value:'failed',label:'失败'},{value:'cancelled',label:'已取消'}];
const priorities=[{value:'low',label:'低'},{value:'normal',label:'普通'},{value:'high',label:'高'},{value:'urgent',label:'紧急'}];

interface OForm{customer_object_id:string;demand:number;priority:string;time_window_start:string;time_window_end:string;available_at_s:number;deadline_s:number}
const form=ref<OForm>({customer_object_id:'',demand:2.5,priority:'normal',time_window_start:'',time_window_end:'',available_at_s:0,deadline_s:0});
const rules:FormRules<OForm>={customer_object_id:[{required:true,message:'请选择客户点',trigger:'change'}],demand:[{required:true,message:'请输入需求量',trigger:'blur'}]};

// ===== 批量生成 =====
const batchGenVisible=ref(false);const batchGenLoading=ref(false);const batchGenFormRef=ref<FormInstance>();
interface BGF{count:number;demandMin:number;demandMax:number;priorities:string[];timeWindowDays:number;timeWindowHours:number}
const batchGenForm=ref<BGF>({count:10,demandMin:0.5,demandMax:5,priorities:['normal'],timeWindowDays:7,timeWindowHours:4});
const batchGenRules:FormRules<BGF>={count:[{required:true,message:'请输入数量',trigger:'blur'}],demandMax:[{validator:(_r,v,cb)=>v<batchGenForm.value.demandMin?cb(new Error('最大值不能小于最小值')):cb(),trigger:'change'}],timeWindowDays:[{required:true,message:'请输入天数',trigger:'blur'}]};
interface BGR{succeeded:number;failed:number;errors:string[]}
const batchGenResult=ref<BGR|null>(null);

// ===== 批量导入 =====
const batchImportVisible=ref(false);
const pendingFile=ref<File|null>(null);const fileList=ref<UploadFile[]>([]);
const importPreview=ref<ImportPreviewResponse|null>(null);
const importPreviewLoading=ref(false);const importConfirmLoading=ref(false);

const filteredOrders=computed(()=>filterStatus.value?orders.value.filter(o=>o.status===filterStatus.value):orders.value);

function orderStatusType(s:string):string{const m:Record<string,string>={pending:'info',assigned:'warning',in_transit:'primary',completed:'success',failed:'danger',cancelled:'info'};return m[s]||'info'}
function orderStatusLabel(s:string):string{const o=statusOptions.find(x=>x.value===s);return o?.label||s}
function modeLabel(m?:string):string{const d:Record<string,string>={direct:'直接配送',ugv_first:'UGV先行',uav_first:'UAV先行'};return d[m||'']||'—'}
function getCustomerName(id:string):string{const c=customers.value.find(x=>x.id===id);return c?.name||id?.slice(0,10)||'—'}
function fmtTime(t?:string):string{return t?new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'—'}

async function loadScenarios(){try{const res=await getScenarios({page:1,page_size:50});scenarioList.value=unwrapPaginatedItems<ScenarioPackage>(res.data)}catch{scenarioList.value=[]}}
async function loadOrders(){if(!selectedScenarioId.value){orders.value=[];return};loading.value=true;try{const[r1,r2]=await Promise.all([getOrders(selectedScenarioId.value),getObjects(selectedScenarioId.value)]);orders.value=unwrapResponse<Order[]>(r1.data)||[];const objs=unwrapResponse<{customers?:MapObject[]}>(r2.data);customers.value=objs.customers||[]}catch(e){console.warn('[OrderMgmt] 加载失败:',e);orders.value=[]}finally{loading.value=false}}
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

// ===== 批量生成 =====
function openBatchGenerate(){
  if(!selectedScenarioId.value||customers.value.length===0){ElMessage.warning('请先选择场景并确保场景中有客户点');return}
  batchGenForm.value={count:10,demandMin:0.5,demandMax:5,priorities:['normal'],timeWindowDays:7,timeWindowHours:4};
  batchGenResult.value=null;batchGenVisible.value=true;
}
function pickRandom<T>(arr:T[]):T{return arr[Math.floor(Math.random()*arr.length)]}
function randomInRange(min:number,max:number):number{return Math.round((min+Math.random()*(max-min))*10)/10}
function randomDateInDays(days:number):Date{const d=new Date();d.setDate(d.getDate()+Math.floor(Math.random()*days));d.setHours(Math.floor(Math.random()*24),Math.floor(Math.random()*60),0,0);return d}

async function doBatchGenerate(){
  const valid=await batchGenFormRef.value?.validate().catch(()=>false);if(!valid)return;
  const f=batchGenForm.value;
  batchGenLoading.value=true;batchGenResult.value=null;
  const successList:string[]=[];const errList:string[]=[];
  for(let i=0;i<f.count;i++){
    const cust=pickRandom(customers.value);
    const demand=randomInRange(f.demandMin,f.demandMax);
    const twStart=randomDateInDays(f.timeWindowDays);
    const twEnd=new Date(twStart.getTime()+f.timeWindowHours*3600000);
    const usePriorities=f.priorities.length>0?f.priorities:['normal'];
    const priority=pickRandom(usePriorities);
    try{
      const body:Record<string,unknown>={customer_object_id:cust.id,demand,priority,time_window_start:twStart.toISOString(),time_window_end:twEnd.toISOString()};
      await createOrder(selectedScenarioId.value,body);
      successList.push(`#${i+1} ${cust.name||cust.id.slice(0,8)} ${demand}kg`);
    }catch(e:unknown){
      const err=e as {response?:{data?:{message?:string}}};const msg=err?.response?.data?.message||'未知错误';
      errList.push(`${cust.name||cust.id.slice(0,8)} `+msg);
    }
  }
  batchGenResult.value={succeeded:successList.length,failed:errList.length,errors:errList};
  batchGenLoading.value=false;
  if(successList.length>0){ElMessage.success(`成功生成 ${successList.length} 个订单`);await loadOrders()}
  else{ElMessage.error('生成失败，请检查参数')}
}

// ===== 批量导入 =====
function openBatchImport(){
  if(!selectedScenarioId.value){ElMessage.warning('请先选择场景');return}
  resetImport();batchImportVisible.value=true;
}
function handleFileChange(file:UploadFile){pendingFile.value=file.raw??null}
function handleFileRemove(){pendingFile.value=null}
function resetImport(){pendingFile.value=null;fileList.value=[];importPreview.value=null;}

async function doPreviewImport(){
  if(!pendingFile.value||!selectedScenarioId.value){ElMessage.warning('请先选择 CSV 文件');return}
  importPreviewLoading.value=true;
  try{
    const res=await previewImport(pendingFile.value,'orders',selectedScenarioId.value);
    const data=unwrapResponse<ImportPreviewResponse>(res.data);
    if(!data){ElMessage.error('解析失败，请检查文件格式');return}
    importPreview.value=data;
    if(data.valid){ElMessage.success(`校验通过，${data.counts?.orders??data.counts?.total??0} 条订单待导入`)}
    else{ElMessage.warning(`发现 ${data.errors?.length??0} 个错误，请查看详情`)}
  }catch{/* axios interceptor 已弹窗 */}finally{importPreviewLoading.value=false}
}

async function doConfirmImport(){
  if(!importPreview.value?.valid)return;
  importConfirmLoading.value=true;
  try{
    const res=await confirmImport(importPreview.value.id);
    const data=unwrapResponse<{message?:string}>(res.data);
    ElMessage.success(data?.message||'导入成功');
    batchImportVisible.value=false;resetImport();await loadOrders();
  }catch{/* axios interceptor 已弹窗 */}finally{importConfirmLoading.value=false}
}

loadScenarios();
</script>

<style scoped>
.order-mgmt-page{display:flex;flex-direction:column;height:100%;overflow:hidden;padding:12px;gap:12px}
.top-bar{display:flex;justify-content:space-between;align-items:center}
.bar-left,.bar-right{display:flex;align-items:center;gap:8px}
.order-id{font-family:monospace;font-size:12px;color:#909399}
.uh{margin-left:6px;font-size:12px;color:#909399}
.na{color:#c0c4cc}
/* ===== 批量生成结果 ===== */
.batch-result{margin-top:12px;padding:12px;border-radius:6px;background:#f0f9eb;border:1px solid #b3e19d}
.batch-result.has-error{background:#fef0f0;border-color:#fab6b6}
.result-summary{display:flex;gap:16px;font-weight:600;font-size:14px}
.result-ok{color:#67c23a}.result-err{color:#f56c6c}
.result-error-list{margin-top:8px;max-height:180px;overflow-y:auto}
.err-item{font-size:12px;color:#e6a23c;line-height:1.8}
/* ===== 批量导入预览 ===== */
.import-step-1{padding:4px 0}
.preview-header{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.preview-title{font-weight:600;font-size:15px}
.preview-counts{display:flex;gap:24px;margin-bottom:12px}
.count-item{text-align:center}.count-num{display:block;font-size:28px;font-weight:700;color:#409eff}.count-label{font-size:12px;color:#909399}
.count-item.has-err .count-num{color:#f56c6c}
.preview-errors{max-height:240px;overflow-y:auto;background:#fef0f0;border:1px solid #fab6b6;border-radius:6px;padding:10px}
.err-row{display:flex;gap:8px;font-size:12px;line-height:2;border-bottom:1px solid #fde2e2}
.err-row:last-child{border-bottom:none}
.err-row-n{color:#909399;min-width:48px}.err-row-f{color:#e6a23c;min-width:64px;font-family:monospace}.err-row-m{color:#f56c6c;flex:1}
</style>
