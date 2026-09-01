<template>
  <div class="vertical-channels-page">
    <div class="channels-toolbar">
      <span class="page-desc">定义起降点与高度层之间的垂直通道。UAV 只能通过安全的通道进入目标高度层。</span>
      <el-button type="primary" size="small" :disabled="!scenarioId" @click="openCreate">
        <el-icon><Plus /></el-icon>新增通道
      </el-button>
    </div>
    <el-table :data="channels" style="width:100%" size="small" stripe border max-height="400" v-loading="loading">
      <el-table-column prop="name" label="通道名称" min-width="160" />
      <el-table-column label="起降点" min-width="120">
        <template #default="{ row }">{{ getLandingPointName(row) }}</template>
      </el-table-column>
      <el-table-column label="可达高度层" min-width="180">
        <template #default="{ row }">
          <el-tag v-for="lid in getArr(row,'layer_ids')" :key="lid" size="small" type="primary" class="layer-tag">{{ getLayerName(lid) }}</el-tag>
          <span v-if="getArr(row,'layer_ids').length===0" style="color:#999">—</span>
        </template>
      </el-table-column>
      <el-table-column label="安全" width="80" align="center">
        <template #default="{ row }">
          <el-tag :type="getBool(row,'safe',true)?'success':'warning'" size="small" effect="dark">{{ getBool(row,'safe',true)?'安全':'限制' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="代价" width="70" align="center">
        <template #default="{ row }">{{ getNum(row,'cost') }}</template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{ row }">
          <el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-popconfirm title="确定删除此通道？" @confirm="doDelete(row.id)">
            <template #reference><el-button size="small" link type="danger">删除</el-button></template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && channels.length===0" description="暂无起降通道数据" />

    <!-- 新增/编辑对话框 -->
    <el-dialog v-model="dialogVisible" :title="isEditing?'编辑通道':'新增通道'" width="500px" destroy-on-close :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="名称" prop="name">
          <el-input v-model="form.name" placeholder="例：起降点A至L1/L2" maxlength="60" />
        </el-form-item>
        <el-form-item label="起降点" prop="landing_point_id">
          <el-select v-model="form.landing_point_id" style="width:100%" placeholder="选择起降点">
            <el-option v-for="lp in landingPoints" :key="lp.id" :label="lp.name" :value="lp.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="可达高度层" prop="layer_ids">
          <el-select v-model="form.layer_ids" style="width:100%" multiple placeholder="选择高度层（可多选）">
            <el-option v-for="al in airspaceLayers" :key="al.id" :label="al.name" :value="al.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="安全状态">
          <el-switch v-model="form.safe" active-text="安全" inactive-text="限制" />
        </el-form-item>
        <el-form-item label="通道代价">
          <el-input-number v-model="form.cost" :min="0" :step="1" style="width:180px" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible=false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="doSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { getObjects, createObject, updateObject, deleteObject } from '@/api/index';
import { unwrapResponse } from '@/utils/api';
import type { MapObject, ObjectsLayerData } from '@/types/index';
import type { FormInstance, FormRules } from 'element-plus';

const props = defineProps<{ scenarioId: string }>();

const loading = ref(false); const saving = ref(false);
const channels = ref<MapObject[]>([]);
const landingPoints = ref<MapObject[]>([]);
const airspaceLayers = ref<MapObject[]>([]);
const dialogVisible = ref(false); const isEditing = ref(false);
const editingId = ref<string | null>(null);
const formRef = ref<FormInstance>();

interface ChForm { name: string; landing_point_id: string; layer_ids: string[]; safe: boolean; cost: number }
const form = ref<ChForm>({ name: '', landing_point_id: '', layer_ids: [], safe: true, cost: 0 });
const rules: FormRules<ChForm> = {
  name: [{ required: true, message: '请输入通道名称', trigger: 'blur' }],
  landing_point_id: [{ required: true, message: '请选择起降点', trigger: 'change' }],
  layer_ids: [{ required: true, message: '至少选择一个高度层', trigger: 'change' }],
};

function getArr(row:MapObject,key:string):string[]{return((row.properties as Record<string,unknown>)[key] as string[])||[]}
function getNum(row:MapObject,key:string):number{return((row.properties as Record<string,unknown>)[key] as number)||0}
function getBool(row:MapObject,key:string,def:boolean):boolean{const v=(row.properties as Record<string,unknown>)[key];return v!==undefined?!!v:def}
function getLandingPointName(row:MapObject):string{const id=getNum(row,'landing_point_id')||((row.properties as Record<string,unknown>).landing_point_id as string);const lp=landingPoints.value.find(p=>p.id===String(id));return lp?.name||String(id||'—')}
function getLayerName(id:string):string{const l=airspaceLayers.value.find(a=>a.id===id);return l?.name||id}

async function loadData(){
  if(!props.scenarioId){channels.value=[];return}
  loading.value=true;
  try{
    const objRes=await getObjects(props.scenarioId);
    const objs=unwrapResponse<ObjectsLayerData>(objRes.data);
    channels.value=objs.vertical_channels||[];
    landingPoints.value=objs.landing_points||[];
    airspaceLayers.value=objs.airspace_layers||[];
  }catch{channels.value=[]}finally{loading.value=false}
}
watch(()=>props.scenarioId,()=>loadData(),{immediate:true});

function openCreate(){isEditing.value=false;editingId.value=null;form.value={name:'',landing_point_id:'',layer_ids:[],safe:true,cost:0};dialogVisible.value=true}
function openEdit(row:MapObject){isEditing.value=true;editingId.value=row.id;const p=row.properties as Record<string,unknown>;form.value={name:row.name,landing_point_id:(p.landing_point_id as string)||'',layer_ids:(p.layer_ids as string[])||[],safe:(p.safe as boolean)!==false,cost:(p.cost as number)||0};dialogVisible.value=true}

async function doSave(){
  const valid=await formRef.value?.validate().catch(()=>false);if(!valid)return;
  saving.value=true;
  try{
    const body={name:form.value.name,properties:{landing_point_id:form.value.landing_point_id,layer_ids:form.value.layer_ids,safe:form.value.safe,cost:form.value.cost}};
    if(isEditing.value&&editingId.value){await updateObject(props.scenarioId,'vertical_channels',editingId.value,body);ElMessage.success('通道已更新')}
    else{await createObject(props.scenarioId,'vertical_channels',body);ElMessage.success('通道已创建')}
    dialogVisible.value=false;await loadData();
  }catch{}finally{saving.value=false}
}
async function doDelete(id:string){try{await deleteObject(props.scenarioId,'vertical_channels',id);ElMessage.success('通道已删除');await loadData()}catch{}}
</script>

<style scoped>
.vertical-channels-page{display:flex;flex-direction:column;gap:12px}
.channels-toolbar{display:flex;justify-content:space-between;align-items:center}
.page-desc{font-size:13px;color:#909399}
.layer-tag{margin:0 2px}
</style>
