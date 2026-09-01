<template>
  <div class="vehicle-mgmt-page">
    <!-- 顶部工具栏 -->
    <div class="top-bar">
      <div class="bar-left">
        <el-select v-model="selectedScenarioId" placeholder="选择场景..." size="small" style="width:200px" clearable @change="onScenarioChange">
          <el-option v-for="s in scenarioList" :key="s.id" :label="s.name" :value="s.id" />
        </el-select>
        <el-tag v-if="!selectedScenarioId" size="small" type="info">请先选择场景</el-tag>
        <el-button type="primary" size="small" :disabled="!selectedScenarioId" @click="openCreate">
          <el-icon><Plus /></el-icon>新增车辆
        </el-button>
        <el-button size="small" :disabled="!selectedScenarioId" @click="loadVehicles" :loading="loading">
          <el-icon><Refresh /></el-icon>刷新
        </el-button>
      </div>
      <div class="bar-right">
        <el-radio-group v-model="filterType" size="small">
          <el-radio-button value="">全部</el-radio-button>
          <el-radio-button value="uav">UAV</el-radio-button>
          <el-radio-button value="ugv">UGV</el-radio-button>
        </el-radio-group>
      </div>
    </div>

    <!-- 车辆表格 -->
    <el-table :data="filteredVehicles" style="width:100%" size="small" stripe border v-loading="loading" max-height="calc(100vh - 160px)">
      <el-table-column prop="name" label="名称" min-width="120" />
      <el-table-column label="类型" width="70" align="center">
        <template #default="{row}"><el-tag :type="row.vehicle_type==='uav'?'primary':'success'" size="small">{{row.vehicle_type.toUpperCase()}}</el-tag></template>
      </el-table-column>
      <el-table-column label="载重" width="80" align="center">
        <template #default="{row}">{{row.capacity}}kg</template>
      </el-table-column>
      <el-table-column label="速度" width="90" align="center">
        <template #default="{row}">{{row.speed_mps}}m/s</template>
      </el-table-column>
      <el-table-column label="电量" width="80" align="center">
        <template #default="{row}">
          <el-progress :percentage="row.battery_percent" :stroke-width="6" :show-text="true" :color="row.battery_percent>30?'#67C23A':row.battery_percent>15?'#E6A23C':'#F56C6C'" />
        </template>
      </el-table-column>
      <el-table-column label="载货" width="80" align="center">
        <template #default="{row}">{{(row.payload_kg||0)}}kg</template>
      </el-table-column>
      <el-table-column label="状态" width="90" align="center">
        <template #default="{row}"><el-tag :type="statusType(row.status)" size="small">{{statusLabel(row.status)}}</el-tag></template>
      </el-table-column>
      <el-table-column label="归属" min-width="120">
        <template #default="{row}">{{homeInfo(row)}}</template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{row}">
          <el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-popconfirm title="确定删除此车辆？" @confirm="doDelete(row.id)"><template #reference><el-button size="small" link type="danger">删除</el-button></template></el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && filteredVehicles.length===0 && selectedScenarioId" description="暂无车辆数据" />

    <!-- 新增/编辑对话框 -->
    <el-dialog v-model="dialogVisible" :title="isEditing?'编辑车辆':'新增车辆'" width="520px" destroy-on-close :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="名称" prop="name"><el-input v-model="form.name" placeholder="例：UAV-03" maxlength="60" /></el-form-item>
        <el-form-item label="类型" prop="vehicle_type">
          <el-radio-group v-model="form.vehicle_type" @change="onTypeChange">
            <el-radio value="uav">UAV 无人机</el-radio>
            <el-radio value="ugv">UGV 无人车</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="载重" prop="capacity"><el-input-number v-model="form.capacity" :min="0.1" :step="0.5" style="width:180px" /><span class="uh">kg (> 0)</span></el-form-item>
        <el-form-item label="速度" prop="speed_mps"><el-input-number v-model="form.speed_mps" :min="0.1" :step="1" style="width:180px" /><span class="uh">m/s (> 0)</span></el-form-item>
        <el-form-item label="初始电量"><el-input-number v-model="form.battery_percent" :min="0" :max="100" :step="5" style="width:180px" /><span class="uh">% (0-100)</span></el-form-item>
        <el-form-item label="初始载货"><el-input-number v-model="form.payload_kg" :min="0" :step="0.5" style="width:180px" /><span class="uh">kg</span></el-form-item>

        <!-- UAV 专属 -->
        <template v-if="form.vehicle_type==='uav'">
          <el-form-item label="起降点">
            <el-select v-model="form.home_landing_point_id" style="width:100%" placeholder="选择起降点（可选，不选则自动分配）" clearable>
              <el-option v-for="lp in landingPoints" :key="lp.id" :label="lp.name" :value="lp.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="巡航高度"><el-input-number v-model="form.cruise_altitude_m" :min="0" :step="5" style="width:180px" /><span class="uh">m</span></el-form-item>
          <el-form-item label="保留电量"><el-input-number v-model="form.reserve_battery_percent" :min="0" :max="100" :step="5" style="width:180px" /><span class="uh">%</span></el-form-item>
        </template>

        <!-- UGV 专属 -->
        <template v-if="form.vehicle_type==='ugv'">
          <el-form-item label="出发点类型" prop="home_object_type"><el-select v-model="form.home_object_type" style="width:100%" placeholder="选择类型"><el-option value="warehouses" label="仓库"/><el-option value="rendezvous_points" label="交接点"/></el-select></el-form-item>
          <el-form-item label="出发点" prop="home_object_id">
            <el-select v-model="form.home_object_id" style="width:100%" placeholder="选择出发点" clearable>
              <el-option v-for="obj in ugvHomeOptions" :key="obj.id" :label="obj.name" :value="obj.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="保留电量"><el-input-number v-model="form.reserve_battery_percent" :min="0" :max="100" :step="5" style="width:180px" /><span class="uh">%</span></el-form-item>
        </template>
      </el-form>
      <template #footer><el-button @click="dialogVisible=false">取消</el-button><el-button type="primary" :loading="saving" @click="doSave">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus, Refresh } from '@element-plus/icons-vue';
import { getScenarios, getVehicles, createVehicle, updateVehicle, deleteVehicle, getObjects } from '@/api/index';
import { unwrapPaginatedItems, unwrapResponse } from '@/utils/api';
import type { ScenarioPackage, Vehicle, MapObject, ObjectsLayerData, CreateVehicleRequest, VehicleProperties } from '@/types/index';
import type { FormInstance, FormRules } from 'element-plus';

const selectedScenarioId=ref('');const scenarioList=ref<ScenarioPackage[]>([]);
const vehicles=ref<Vehicle[]>([]);const loading=ref(false);const saving=ref(false);
const filterType=ref('');const dialogVisible=ref(false);const isEditing=ref(false);
const editingId=ref<string|null>(null);const formRef=ref<FormInstance>();
const landingPoints=ref<MapObject[]>([]);const ugvHomeObjects=ref<MapObject[]>([]);

interface VForm{name:string;vehicle_type:'uav'|'ugv';capacity:number;speed_mps:number;battery_percent:number;payload_kg:number;home_landing_point_id:string;home_object_type:string;home_object_id:string;cruise_altitude_m:number;reserve_battery_percent:number}
const form=ref<VForm>({name:'',vehicle_type:'uav',capacity:5,speed_mps:15,battery_percent:100,payload_kg:0,home_landing_point_id:'',home_object_type:'warehouses',home_object_id:'',cruise_altitude_m:45,reserve_battery_percent:15});
const rules:FormRules<VForm>={name:[{required:true,message:'请输入名称',trigger:'blur'}],capacity:[{required:true,message:'请输入载重',trigger:'blur'}],speed_mps:[{required:true,message:'请输入速度',trigger:'blur'}]};

const filteredVehicles=computed(()=>filterType.value?vehicles.value.filter(v=>v.vehicle_type===filterType.value):vehicles.value);
const ugvHomeOptions=computed(()=>{if(form.value.home_object_type==='warehouses')return ugvHomeObjects.value.filter(o=>landingPoints.value.find(p=>p.id===o.id));return ugvHomeObjects.value.filter(o=>!landingPoints.value.find(p=>p.id===o.id))});

function statusType(s:string):string{const m:Record<string,string>={idle:'info',en_route:'primary',delivering:'warning',returning:'warning',charging:'info',maintenance:'danger',fault:'danger'};return m[s]||'info'}
function statusLabel(s:string):string{const m:Record<string,string>={idle:'待命',en_route:'行进中',delivering:'配送中',returning:'返航中',charging:'充电中',maintenance:'维护中',fault:'故障'};return m[s]||s}
function homeInfo(v:Vehicle):string{const p=v.properties;if(v.vehicle_type==='uav'){const id=p?.home_landing_point_id;if(!id)return'自动分配';const lp=landingPoints.value.find(l=>l.id===id);return lp?.name||id}const oid=p?.home_object_id;if(!oid)return'—';const obj=ugvHomeObjects.value.find(o=>o.id===oid);return obj?.name||oid}

async function loadScenarios(){try{const res=await getScenarios({page:1,page_size:50});scenarioList.value=unwrapPaginatedItems<ScenarioPackage>(res.data)}catch{scenarioList.value=[]}}
async function loadVehicles(){if(!selectedScenarioId.value){vehicles.value=[];return};loading.value=true;try{const[r1,r2]=await Promise.all([getVehicles(selectedScenarioId.value),getObjects(selectedScenarioId.value)]);vehicles.value=unwrapResponse<Vehicle[]>(r1.data)||[];const objs=unwrapResponse<ObjectsLayerData>(r2.data);landingPoints.value=objs.landing_points||[];ugvHomeObjects.value=[...(objs.warehouses||[]),...(objs.rendezvous_points||[])];}catch(e){console.warn('[VehicleMgmt] 加载失败:',e);vehicles.value=[]}finally{loading.value=false}}
function onScenarioChange(){loadVehicles()}
watch(()=>selectedScenarioId.value,()=>{if(selectedScenarioId.value)loadVehicles()});

function onTypeChange(){form.value.home_landing_point_id='';form.value.home_object_type='warehouses';form.value.home_object_id=''}
function openCreate(){isEditing.value=false;editingId.value=null;form.value={name:'',vehicle_type:'uav',capacity:5,speed_mps:15,battery_percent:100,payload_kg:0,home_landing_point_id:'',home_object_type:'warehouses',home_object_id:'',cruise_altitude_m:45,reserve_battery_percent:15};dialogVisible.value=true}
function openEdit(row:Vehicle){isEditing.value=true;editingId.value=row.id;const p=row.properties||{};form.value={name:row.name,vehicle_type:row.vehicle_type,capacity:row.capacity,speed_mps:row.speed_mps,battery_percent:row.battery_percent,payload_kg:row.payload_kg||0,home_landing_point_id:p.home_landing_point_id||'',home_object_type:p.home_object_type||'warehouses',home_object_id:p.home_object_id||'',cruise_altitude_m:p.cruise_altitude_m||45,reserve_battery_percent:p.reserve_battery_percent||(row.vehicle_type==='uav'?15:20)};dialogVisible.value=true}

async function doSave(){
  const valid=await formRef.value?.validate().catch(()=>false);if(!valid)return;
  saving.value=true;
  try{
    const props:VehicleProperties={reserve_battery_percent:form.value.reserve_battery_percent};
    if(form.value.vehicle_type==='uav'){if(form.value.home_landing_point_id)props.home_landing_point_id=form.value.home_landing_point_id;if(form.value.cruise_altitude_m)props.cruise_altitude_m=form.value.cruise_altitude_m}
    else{if(form.value.home_object_id){props.home_object_id=form.value.home_object_id;props.home_object_type=form.value.home_object_type as 'warehouses'|'rendezvous_points'}}
    const body:CreateVehicleRequest={name:form.value.name,vehicle_type:form.value.vehicle_type,capacity:form.value.capacity,speed_mps:form.value.speed_mps,battery_percent:form.value.battery_percent,payload_kg:form.value.payload_kg,properties:props};
    if(isEditing.value&&editingId.value){await updateVehicle(selectedScenarioId.value,editingId.value,body);ElMessage.success('车辆已更新')}
    else{await createVehicle(selectedScenarioId.value,body);ElMessage.success('车辆已创建')}
    dialogVisible.value=false;await loadVehicles();
  }catch{}finally{saving.value=false}
}
async function doDelete(id:string){try{await deleteVehicle(selectedScenarioId.value,id);ElMessage.success('已删除');await loadVehicles()}catch{}}

loadScenarios();
</script>

<style scoped>
.vehicle-mgmt-page{display:flex;flex-direction:column;height:100%;overflow:hidden;padding:12px;gap:12px}
.top-bar{display:flex;justify-content:space-between;align-items:center}
.bar-left,.bar-right{display:flex;align-items:center;gap:8px}
.uh{margin-left:6px;font-size:12px;color:#909399}
</style>
