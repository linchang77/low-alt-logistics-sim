# Week 4-5 工作汇报（里程碑总结）

> 本期目标：完成「3D 实时渲染闭环」并达成 5-6 周「可演示初步原型」里程碑。对照平台规划 v1.0 的 5 项演示标准逐项闭环。

## 一、3D 实时渲染（Week 4）

- 新增车辆图层组件 `VehicleLayer.vue`（纯逻辑组件），每次 tick / WebSocket 推送后同步所有 UAV/UGV 位置、朝向与状态
- 新增 `cesium-vehicle.ts`：UAV 用蓝色四轴图标、UGV 用绿色卡车图标；实体 ID 统一为 `vehicle-{id}`
- 新增 `cesium-icons.ts` + `cesium-label-declutter.ts`：图标生成 + 标签避让，车辆密集时标签不重叠
- 新增 `cesium-trajectory.ts`：航点（waypoint）+ 轨迹线（trajectory）渲染，可独立开关
- 新增 `VehiclePopup.vue`：点击车辆弹出详情（名称、电量、当前任务、所在高度层）
- 相机快捷视角：顶视图 / 侧视图 / 跟随 UAV 三个一键视角

## 二、实时数据推送（Week 4）

- 新增 `useSimulationWebSocket.ts` 组合式函数，封装连接、重连、心跳与消息分发
- 仿真启动后自动连接 WebSocket，接收后端 `simulation_status` 推送，驱动车辆位置、指标卡与配送趋势图连续刷新
- 图表推进逻辑统一改为监听 `statusMetrics` 引用变化，自动运行（WebSocket）与手动单步（tick）两种模式共用一条数据流

## 三、里程碑五项演示标准闭环（Week 5）

### 1. 换底图（可看清）
- `CesiumMap.vue` 更换为更清晰的底图，解决原先图标过多、地图看不明的问题

### 2. 右侧数据栏显示修复
- 「高度层占用」面板原先显示裸 UUID，现改为显示高度层名称
- 通过 `run.config.source_id_maps.objects`（源对象 ID → 工作对象 ID）反向映射，结合场景高度层列表还原可读名称

### 3. 任务列表丰富
- 任务详情弹窗新增「运送失败」原因展示，分「根本原因 / 直接原因」两级
- 根本原因来自 `safety.violation` 事件（建筑碰撞 / 禁飞区侵入 → 触发车辆故障），直接原因来自 `task.failed` 事件
- 失败原因查询同时拉取任务自身与关联车辆的事件日志并合并去重

### 4. 复杂任务测试与 bug 修复
- 构建空地协同场景，跑通「UGV 前运 + UAV 末端配送」与「UAV 前运 + UGV 接驳」完整链路
- 修复：UGV 路线被安全检查判定穿过建筑 → 车辆故障 → 场景无备用 UGV → 陆运任务失败，此前只显示「无可用替补车辆」，现能定位到「路线穿建筑」这一根本原因

### 5. 完整流程 Demo
- 打通端到端脚本：场景生成/导入 → 保存 → 启动 → 暂停/单步/重置 → 观察地图与日志 → 完成并回放

## 基础设施

- 后端地址走 Vite 代理（`/api/v1` + `/ws`），消除跨域 CORS 问题
- 运行创建接口返回完整 `SimulationRun`（含 `config.source_id_maps`），前端据此解析实体 ID 映射
- 事件日志接口（`GET /simulation-runs/{id}/event-log`）用于失败原因追踪与任务详情展示
