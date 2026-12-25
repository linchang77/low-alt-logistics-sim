<template>
  <div class="layer-transitions-page">
    <div class="toolbar">
      <span class="desc">层间切换节点定义。路径规划以 safe=true、方向正确、载具允许的转换构造最小代价层序列。</span>
      <el-button type="primary" size="small" :disabled="!scenarioId" @click="openCreate"><el-icon><Plus /></el-icon>新增切换节点</el-button>
    </div>
    <el-table :data="transitions" style="width:100%" size="small" stripe border max-height="400" v-loading="loading">
      <el-table-column prop="name" label="节点名称" min-width="140" />
      <el-table-column label="来源层 → 目标层" min-width="180">
        <template #default="{row}">{{getLayerName(getProp(row,'from_layer_id'))}} → {{getLayerName(getProp(row,'to_layer_id'))}}</template>
      </el-table-column>
      <el-table-column label="节点标识" width="100" align="center">
        <template #default="{row}">{{getProp(row,'node_id')||'—'}}</template>
      </el-table-column>
      <el-table-column label="位置" width="160" align="center">
        <template #default="{row}">{{ formatPos(row.position) }}</template>
      </el-table-column>
      <el-table-column label="安全" width="80" align="center">
        <template #default="{row}"><el-tag :type="getBool(row,'safe',true)?'success':'warning'" size="small" effect="dark">{{getBool(row,'safe',true)?'安全':'限制'}}</el-tag></template>
      </el-table-column>
      <el-table-column label="代价" width="70" align="center">
        <template #default="{row}">{{getNum(row,'cost')}}</template>
      </el-table-column>
      <el-table-column label="允许载具" width="100" align="center">
        <template #default="{row}"><el-tag v-for="vt in getArr(row,'vehicle_types')" :key="vt" size="small" :type="vt==='uav'?'primary':'success'" style="margin:0 1px">{{vt.toUpperCase()}}</el-tag><span v-if="!getArr(row,'vehicle_types').length">—</span></template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{row}">
          <el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-popconfirm title="确定删除？" @confirm="doDelete(row.id)"><template #reference><el-button size="small" link type="danger">删除</el-button></template></el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && transitions.length===0" description="暂无层间切换节点" />

    <el-dialog v-model="dialogVisible" :title="isEditing?'编辑切换节点':'新增切换节点'" width="520px" destroy-on-close :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="名称" prop="name"><el-input v-model="form.name" placeholder="例：L1升L2转换点" maxlength="60" /></el-form-item>
        <el-form-item label="来源层" prop="from_layer_id">
          <el-select v-model="form.from_layer_id" style="width:100%" placeholder="选择来源高度层"><el-option v-for="al in airspaceLayers" :key="al.id" :label="al.name" :value="al.id" /></el-select>
        </el-form-item>
        <el-form-item label="目标层" prop="to_layer_id">
          <el-select v-model="form.to_layer_id" style="width:100%" placeholder="选择目标高度层（不同于来源层）"><el-option v-for="al in filteredToLayers" :key="al.id" :label="al.name" :value="al.id" /></el-select>
        </el-form-item>
        <el-form-item label="节点标识" prop="node_id"><el-input v-model="form.node_id" placeholder="前端自定义稳定标识（如 switch-01）" maxlength="40" /></el-form-item>
        <el-form-item label="切换位置" prop="lon" required><div class="pos-row"><span>经</span><el-input-number v-model="form.lon" :min="-180" :max="180" :precision="4" :step="0.01" size="small" style="width:150px" /><span style="margin-left:8px">纬</span><el-input-number v-model="form.lat" :min="-90" :max="90" :precision="4" :step="0.01" size="small" style="width:150px" /></div></el-form-item>
        <el-form-item label="安全状态"><el-switch v-model="form.safe" active-text="安全" inactive-text="限制" /></el-form-item>
        <el-form-item label="切换代价"><el-input-number v-model="form.cost" :min="0" :step="1" style="width:180px" /></el-form-item>
        <el-form-item label="允许载具" prop="vehicle_types"><el-checkbox-group v-model="form.vehicle_types"><el-checkbox value="uav">UAV</el-checkbox><el-checkbox value="ugv">UGV</el-checkbox></el-checkbox-group></el-form-item>
      </el-form>
      <el-alert v-if="form.from_layer_id && form.from_layer_id===form.to_layer_id" title="来源层和目标层不能相同" type="error" show-icon :closable="false" style="margin-bottom:8px" />
      <template #footer><el-button @click="dialogVisible=false">取消</el-button><el-button type="primary" :loading="saving" @click="doSave">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { getObjects, createObject, updateObject, deleteObject } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import { DEFAULT_CENTER } from '@/utils/coord';
import type { MapObject, GeoCoordinate, ObjectsLayerData } from '@/types/index';
import type { FormInstance, FormRules } from 'element-plus';

const props = defineProps<{ scenarioId: string }>();

const loading=ref(false);const saving=ref(false);
const transitions=ref<MapObject[]>([]);
const airspaceLayers=ref<MapObject[]>([]);
const dialogVisible=ref(false);const isEditing=ref(false);
const editingId=ref<string|null>(null);
const formRef=ref<FormInstance>();

interface TrForm{name:string;from_layer_id:string;to_layer_id:string;node_id:string;lon:number;lat:number;safe:boolean;cost:number;vehicle_types:string[]}
const form=ref<TrForm>({name:'',from_layer_id:'',to_layer_id:'',node_id:'',lon:DEFAULT_CENTER.lon,lat:DEFAULT_CENTER.lat,safe:true,cost:0,vehicle_types:['uav']});
const rules:FormRules<TrForm>={name:[{required:true,message:'请输入名称',trigger:'blur'}],from_layer_id:[{required:true,message:'请选择来源层',trigger:'change'}],to_layer_id:[{required:true,message:'请选择目标层',trigger:'change'}],vehicle_types:[{required:true,message:'至少选择一种载具',trigger:'change'}]};

const filteredToLayers=computed(()=>airspaceLayers.value.filter(l=>l.id!==form.value.from_layer_id));

function getProp(row:MapObject,key:string):unknown{return(row.properties as Record<string,unknown>)[key]}
function getArr(row:MapObject,key:string):string[]{return((row.properties as Record<string,unknown>)[key] as string[])||[]}
function getNum(row:MapObject,key:string):number{return((row.properties as Record<string,unknown>)[key] as number)||0}
function getBool(row:MapObject,key:string,def:boolean):boolean{const v=(row.properties as Record<string,unknown>)[key];return v!==undefined?!!v:def}
function getLayerName(id:unknown):string{const sid=String(id??'');const l=airspaceLayers.value.find(a=>a.id===sid);return l?.name||sid}
function formatPos(p?:GeoCoordinate):string{return p?`${p.lon.toFixed(4)}, ${p.lat.toFixed(4)}`:'—'}

async function loadData(){
  if(!props.scenarioId){transitions.value=[];return}
  loading.value=true;
  try{
    const objRes=await getObjects(props.scenarioId);
    const objs=unwrapResponse<ObjectsLayerData>(objRes.data);
    transitions.value=objs.layer_transitions||[];
    airspaceLayers.value=objs.airspace_layers||[];
  }catch{transitions.value=[]}finally{loading.value=false}
}
watch(()=>props.scenarioId,()=>loadData(),{immediate:true});

function openCreate(){isEditing.value=false;editingId.value=null;form.value={name:'',from_layer_id:'',to_layer_id:'',node_id:'',lon:DEFAULT_CENTER.lon,lat:DEFAULT_CENTER.lat,safe:true,cost:0,vehicle_types:['uav']};dialogVisible.value=true}
function openEdit(row:MapObject){isEditing.value=true;editingId.value=row.id;const p=row.properties as Record<string,unknown>;form.value={name:row.name,from_layer_id:(p.from_layer_id as string)||'',to_layer_id:(p.to_layer_id as string)||'',node_id:(p.node_id as string)||'',lon:row.position?.lon||DEFAULT_CENTER.lon,lat:row.position?.lat||DEFAULT_CENTER.lat,safe:(p.safe as boolean)!==false,cost:(p.cost as number)||0,vehicle_types:(p.vehicle_types as string[])||['uav']};dialogVisible.value=true}

async function doSave(){
  const valid=await formRef.value?.validate().catch(()=>false);if(!valid)return;
  if(form.value.from_layer_id===form.value.to_layer_id){ElMessage.warning('来源层和目标层不能相同');return}
  saving.value=true;
  try{
    const body={name:form.value.name,position:{lon:form.value.lon,lat:form.value.lat},properties:{from_layer_id:form.value.from_layer_id,to_layer_id:form.value.to_layer_id,node_id:form.value.node_id,cost:form.value.cost,safe:form.value.safe,vehicle_types:form.value.vehicle_types}};
    if(isEditing.value&&editingId.value){await updateObject(props.scenarioId,'layer_transitions',editingId.value,body);ElMessage.success('切换节点已更新')}
    else{await createObject(props.scenarioId,'layer_transitions',body);ElMessage.success('切换节点已创建')}
    dialogVisible.value=false;await loadData();
  }catch{}finally{saving.value=false}
}
async function doDelete(id:string){try{await deleteObject(props.scenarioId,'layer_transitions',id);ElMessage.success('已删除');await loadData()}catch{}}
</script>

<style scoped>
.layer-transitions-page{display:flex;flex-direction:column;gap:12px}
.toolbar{display:flex;justify-content:space-between;align-items:center}
.desc{font-size:13px;color:#909399}
.pos-row{display:flex;align-items:center;gap:0;font-size:13px;color:#606266}
</style>
