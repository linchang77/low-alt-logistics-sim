<template>
  <div class="route-validator">
    <h4>路线预检</h4>
    <div class="waypoint-list">
      <div v-for="(wp,i) in waypoints" :key="i" class="wp-row">
        <span class="wp-idx">{{i+1}}</span>
        <span>经 {{wp.lon.toFixed(4)}} 纬 {{wp.lat.toFixed(4)}}</span><span v-if="wp.altitude_m!=null"> 高 {{wp.altitude_m}}m</span>
        <el-button size="small" link type="danger" @click="removeWp(i)">移除</el-button>
      </div>
      <el-button size="small" @click="addWpFromInput" :disabled="!wpInput">+ 添加航点</el-button>
    </div>
    <div class="wp-input-row">
      <span>经</span><el-input-number v-model="wpLon" :min="-180" :max="180" :precision="4" :step="0.01" size="small" style="width:130px" />
      <span>纬</span><el-input-number v-model="wpLat" :min="-90" :max="90" :precision="4" :step="0.01" size="small" style="width:130px" />
      <span>高</span><el-input-number v-model="wpAlt" :min="0" :step="5" size="small" style="width:100px" />
      <el-button size="small" @click="addWpFromInput">添加</el-button>
    </div>
    <el-divider />
    <div class="val-opts">
      <span>载具:</span><el-select v-model="vehicleType" size="small" style="width:90px"><el-option value="uav" label="UAV"/><el-option value="ugv" label="UGV"/></el-select>
      <span style="margin-left:8px">层:</span><el-select v-model="selectedLayerId" size="small" style="width:150px" clearable placeholder="可选"><el-option v-for="l in layers" :key="l.id" :label="l.name" :value="l.id"/></el-select>
    </div>
    <el-button type="primary" size="small" style="margin-top:8px;width:100%" :loading="validating" :disabled="waypoints.length<2" @click="doValidate">开始预检</el-button>

    <!-- 结果 -->
    <div v-if="result" class="val-result" :class="{safe:result.safe,unsafe:!result.safe}">
      <el-alert v-if="result.safe" title="✅ 路线安全" type="success" :closable="false" show-icon />
      <el-alert v-else :title="`❌ 发现 ${result.violations.length} 个违规`" type="error" :closable="false" show-icon />
      <div v-for="(v,i) in result.violations" :key="i" class="violation-item" @click="$emit('highlight',v)">
        <span class="vio-code">{{v.code}}</span>
        <span v-if="v.point_index!=null" class="vio-pt">航点 {{v.point_index+1}}</span>
        <span class="vio-msg">{{v.message}}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { validateRoute } from '@/api/index';
import { DEFAULT_CENTER } from '@/utils/coord';
import type { GeoCoordinate, MapObject, RouteViolation } from '@/types/index';

const props = defineProps<{ scenarioId: string; layers: MapObject[] }>();
defineEmits<{ highlight: [v: RouteViolation] }>();

const waypoints = ref<GeoCoordinate[]>([]);
const wpLon = ref(DEFAULT_CENTER.lon); const wpLat = ref(DEFAULT_CENTER.lat); const wpAlt = ref(45);
const vehicleType = ref<'uav'|'ugv'>('uav');
const selectedLayerId = ref('');
const validating = ref(false);
const result = ref<{safe:boolean;violations:RouteViolation[]}|null>(null);

const wpInput = computed(()=>`${wpLon.value},${wpLat.value},${wpAlt.value}`);

function addWpFromInput(){waypoints.value.push({lon:wpLon.value,lat:wpLat.value,altitude_m:wpAlt.value||undefined});result.value=null}
function removeWp(i:number){waypoints.value.splice(i,1);result.value=null}

async function doValidate(){
  if(waypoints.value.length<2)return;
  validating.value=true;
  try{
    const res=await validateRoute(props.scenarioId,{points:waypoints.value,vehicle_type:vehicleType.value,layer_ids:selectedLayerId.value?[selectedLayerId.value]:undefined});
    result.value=res.data.data;
  }catch{result.value=null}finally{validating.value=false}
}
</script>

<style scoped>
.route-validator{padding:12px;background:#fff;border:1px solid #e8e8e8;border-radius:6px;font-size:13px}
.route-validator h4{margin:0 0 8px;color:#303133}
.waypoint-list{display:flex;flex-direction:column;gap:4px;margin-bottom:8px}
.wp-row{display:flex;align-items:center;gap:6px;font-size:12px;font-family:monospace}
.wp-idx{font-weight:700;color:#409EFF;width:18px}
.wp-input-row{display:flex;align-items:center;gap:2px;font-size:12px;color:#606266;margin-bottom:4px}
.val-opts{display:flex;align-items:center;gap:4px;font-size:12px;color:#606266}
.val-result{margin-top:8px}
.val-result.safe{border-left:3px solid #67C23A;padding-left:8px}
.val-result.unsafe{border-left:3px solid #F56C6C;padding-left:8px}
.violation-item{display:flex;gap:6px;padding:4px 0;font-size:12px;cursor:pointer;border-bottom:1px solid #f5f5f5}
.violation-item:hover{background:#fff3f3}
.vio-code{font-family:monospace;color:#F56C6C;font-weight:600}
.vio-pt{color:#409EFF}
.vio-msg{color:#606266}
</style>
