# Week 3 工作汇报

## 空域配置模块

- 新增第 4 个 Tab「空域配置」，内含 3 个子 Tab：高度层定义、起降通道、层间切换
- **高度层定义**：支持增删改查，表单包含上/下边界、通行方向（双向/东/西/南/北）、允许载具类型、容量、限速；前端实时校验区间重叠，保存调用 `POST /objects/airspace_layers`
- **起降通道**：下拉选择起降点 + 多选可达高度层，配置安全状态（safe）和通道代价，调用 `POST /objects/vertical_channels`
- **层间切换**：下拉选来源层/目标层（自动过滤相同层）+ 地图位置拾取 + 节点标识，调用 `POST /objects/layer_transitions`
- **路线预检组件**：手动输入或从地图选航点 → 调用 `POST /routes/validate` → 展示违规类型（禁飞区/限高/建筑碰撞等）并高亮对应的地图对象
- 图层开关面板新增「垂直通道」「层间切换」两个图层

## 运力管理页面

- 从占位页改为完整 CRUD 页面：场景选择 + 筛选（全部/UAV/UGV）+ 新增/编辑/删除
- UAV 表单：载重、速度、电量、载货 + 起降点归属（`home_landing_point_id`）+ 巡航高度 + 保留电量
- UGV 表单：出发点类型（仓库/交接点）+ 出发点下拉 + 保留电量，调用 `POST /scenarios/{id}/vehicles`
- 列表展示电量进度条、状态标签（待命/行进中/配送中等）、归属信息

## 订单管理页面

- 从占位页改为完整 CRUD 页面：场景选择 + 状态筛选 + 新增/编辑/删除
- 表单：客户点下拉（来自 GET objects 的 customers 图层）、需求量、时间窗选择器，调用 `POST /scenarios/{id}/orders`
- 列表展示订单号、客户点名称、时间窗、状态标签（待处理/配送中/已完成等）、配送模式

## 仿真控制台

- 完整重写，替换原有的 Demo 页面
- **场景选择 + 地图渲染**：选场景后自动加载所有地图对象（仓库/客户点/起降点/禁飞区/限高区/建筑）并渲染到 Cesium 3D 地图
- **任务生成**：支持 4 种配送模式（direct / auto / ugv_first / uav_first）× 2 种分配策略（nearest / minimum_eta），调用 `POST /tasks/generate`，任务列表按订单分组、按 sequence 排序展示
- **仿真控制栏**：状态机驱动的按钮联动（准备→启动→暂停→单步→完成→重置），步长和种子可配置
- **实时概览面板**：8 个指标卡（在线 UAV/UGV、订单完成率、冲突次数、总订单数、已完成数、交接成功率、平均配送时），高度层占用进度条
- **事件日志面板**：6 类事件筛选（安全/空域/交接/路径/订单/任务），严重度着色（info/warning/error/critical），实时追加
- **协同链路视图**：按订单展示完整运输链路（取货→陆运→交接→空运），交接详情（发送方/接收方/等待时间/排队位置）
- 仿真完整流程打通：generate → createRun → prepare → start → tick 循环 → complete → reset

## 基础设施

- 后端的 `VITE_API_BASE_URL` 从直连远程服务器改为走 Vite 代理（`/api/v1`），解决跨域 CORS 问题
- 统一 API 响应解包工具（`unwrapResponse` / `unwrapPaginatedItems`），兼容后端包裹/直接两种响应格式
- 所有页面场景下拉改用统一的兼容解析逻辑，点击刷新实时显示后端返回的具体错误信息
- 空域配置三个组件统一改用 `GET /objects`（全量图层）替代 `GET /objects/{type}`（不存在的端点），消除 405 错误
- Tick 响应数据流修正：TaskGenerator、StatusPanel、HandoffChainView 统一从 simStore 读取 tick 响应数据，不再使用本地旧数据或源场景数据判断仿真运行状态
- 仿真控制接口修正：创建运行路径 `/scenarios/{id}/simulation-runs`，body 字段对齐 Swagger `OrderInput` schema（`customer_object_id` + `demand` 必填），控制命令改为独立端点（`POST .../prepare`、`/start`、`/pause`、`/complete`），字段名从 `command` 改为 `action`
