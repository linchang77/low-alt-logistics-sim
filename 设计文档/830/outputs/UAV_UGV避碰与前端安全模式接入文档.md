# 低空物流平台：UAV/UGV 避碰与前端安全模式接入文档

> 本文档面向前端开发人员，以当前后端代码为准，说明本次新增的 UAV/UGV 动态避碰、道路动态变化、安全模式、请求参数、事件和结果指标。

## 1. 前端需要做什么

本次前端必须增加的主要功能只有一个：在“创建仿真”界面增加动态安全模式选择，并把选择值放入 `config.traffic_safety_mode`。

推荐显示为三段式选择器：

```text
安全托管（enforce） | 只审计（audit） | 关闭预测（off）
```

建议默认选中 `enforce`。如果当前页面用于比较外部算法与内置算法的原始性能，应默认或明确推荐 `audit`。

其余 UAV/UGV 安全参数属于高级设置，可以放在“高级避碰参数”折叠区域。前端不传时，后端自动使用默认值，不要求用户填写。

## 2. 后端新增了什么能力

### 2.1 UGV 动态防碰撞与绕行

UGV 的道路 Dijkstra 继续负责规划“走哪条路”，新增地面交通控制器负责决定“当前 tick 如何安全行驶”。

平台现在会在 UGV 移动前：

- 检查前车距离，必要时降低速度。
- 预测同一 tick 内的 UGV 轨迹。
- 交叉轨迹或路口冲突时，让低优先级车辆等待。
- 校验内置或外部算法提交的 UGV 路线是否沿开放道路行驶。
- 校验单行道方向。
- 道路关闭后使旧路线失效，并在剩余开放道路上重新规划。

订单优先级顺序为：

```text
urgent > high > normal > low
```

同优先级再比较截止时间和稳定 ID。

### 2.2 UAV 三维动态防碰撞

UAV 原有的建筑、禁飞区、高度限制和空域层检查继续保留。本次新增移动前的三维轨迹预测：

- 同高度交叉飞行存在风险时，低优先级 UAV 减速或悬停。
- 不同高度且三维距离足够时，允许同时通过。
- 活动 UGV 的位置会纳入 UAV 的低空距离检查。
- 合法的空地交接双方允许在交接点汇合，不会被错误拦截。

该控制同时作用于内置算法路线和外部算法路线。

## 3. 接口变化总览

UAV/UGV 避碰没有增加新的仿真创建接口。仍然使用：

```http
POST /api/v1/scenarios/{scenario_id}/simulation-runs
Content-Type: application/json
```

变化是请求体的 `config` 可以增加以下可选字段：

```text
traffic_safety_mode
uav_min_separation_m
uav_reaction_time_s
uav_deceleration_mps2
ugv_min_gap_m
ugv_reaction_time_s
ugv_deceleration_mps2
```

道路关闭和恢复也没有新增接口地址，而是在原有事件接口中增加了 `road_closure` 和 `road_reopen` 两种事件类型。

## 4. 创建仿真请求

完整请求示例：

```json
{
  "algorithm_config_ids": ["algorithm-config-id"],
  "random_seed": 42,
  "step_seconds": 1,
  "speed_multiplier": 1,
  "max_steps": 1000,
  "snapshot_interval_steps": 10,
  "auto_run": false,
  "config": {
    "traffic_safety_mode": "audit",
    "uav_min_separation_m": 10,
    "uav_reaction_time_s": 0.5,
    "uav_deceleration_mps2": 6,
    "ugv_min_gap_m": 2.5,
    "ugv_reaction_time_s": 1,
    "ugv_deceleration_mps2": 4.5
  }
}
```

### 4.1 通用仿真参数

| 参数 | 含义 |
| --- | --- |
| `algorithm_config_ids` | 本次仿真使用的场景算法配置 ID。它来自 `POST/GET /api/v1/scenarios/{scenario_id}/algorithm-configs`，不是上传算法后得到的 `user_algorithm.id`。前端建议明确传入，避免误用场景中其他启用配置。 |
| `random_seed` | 随机种子。相同场景、算法和种子可以尽量复现相同结果。做算法对比时必须保持一致；不传时后端自动生成并在响应中返回。 |
| `step_seconds` | 每个仿真 tick 代表的仿真秒数，默认 `1`。设置为 `1` 表示每次推进 1 个仿真秒。 |
| `speed_multiplier` | 自动运行时仿真速度倍率，默认 `1`。它影响等待下一个 tick 的现实时间，不改变单个 tick 对应的仿真时间。 |
| `max_steps` | 最大 tick 数，默认 `10000`。例如 `step_seconds = 1`、`max_steps = 1000`，最多约运行 1000 个仿真秒。 |
| `snapshot_interval_steps` | 每隔多少个 tick 保存一次完整快照，默认 `10`。 |
| `auto_run` | 是否在调用 `/start` 后自动连续推进，默认 `true`。`false` 时前端调用 `/step` 手动推进。 |

### 4.2 动态安全模式

`traffic_safety_mode` 控制平台是否修改算法给出的动态移动结果。

| 值 | 后端行为 | 适用场景 |
| --- | --- | --- |
| `enforce` | 预测到冲突后，平台实际执行减速、悬停或让行。默认值。 | 平台演示、正常业务运行、安全托管 |
| `audit` | 仍然预测并记录冲突，但不执行建议的减速、悬停或让行，车辆按算法原始结果推进。 | 外部算法与内置算法的真实性能对比 |
| `off` | 完全关闭移动前动态冲突预测，只保留移动后的安全检查。 | 特殊调试 |

> **算法对比必须重点使用 `audit`，不要简单使用 `off`。** `audit` 不会替算法避碰，但仍会记录“如果执行该算法，将出现多少次预测冲突”。`off` 连预测也关闭，只依赖移动后的检查，可能漏掉同一 tick 内相交后又分开的轨迹。

做外部算法真实性能对比时，最少只需要传：

```json
{
  "config": {
    "traffic_safety_mode": "audit"
  }
}
```

其余防碰撞参数可以全部不传，后端会使用默认值。即使在 `audit` 模式下，这些默认参数仍用于判断“什么情况算预测冲突”，但平台不会真的干预车辆。

静态合法性约束不受该模式影响。无论使用哪种模式，以下路线仍会被校验或拒绝：

- UAV 穿越建筑或禁飞区。
- UAV 高度或空域层不合法。
- UGV 离开道路。
- UGV 使用关闭道路或逆行单行道。

### 4.3 UAV 高级参数

| 参数 | 默认值 | 含义 |
| --- | ---: | --- |
| `uav_min_separation_m` | `10` | UAV 最小三维安全距离，单位米。两架飞行器的空间直线距离低于该值时判定存在风险。 |
| `uav_reaction_time_s` | `0.5` | UAV 避碰反应时间，单位秒。越大越保守，会更早降低安全速度。 |
| `uav_deceleration_mps2` | `6` | UAV 最大减速度，单位 `m/s²`。越大表示 UAV 可以更快减速或进入悬停。 |

建议前端约束：距离和减速度必须大于 0，反应时间不能小于 0。

### 4.4 UGV 高级参数

| 参数 | 默认值 | 含义 |
| --- | ---: | --- |
| `ugv_min_gap_m` | `2.5` | 前后两辆 UGV 车身之间的最小净间距，单位米。平台还会计算车辆长度，并不是车辆中心只保持 2.5 米。 |
| `ugv_reaction_time_s` | `1` | UGV 发现前车或冲突后的反应时间，单位秒。越大越早减速。 |
| `ugv_deceleration_mps2` | `4.5` | UGV 最大制动减速度，单位 `m/s²`。越大表示制动能力越强。 |

建议前端约束：间距和减速度必须大于 0，反应时间不能小于 0。

### 4.5 TypeScript 请求类型

```ts
export type TrafficSafetyMode = "enforce" | "audit" | "off";

export interface TrafficSafetyConfig {
  traffic_safety_mode?: TrafficSafetyMode;
  uav_min_separation_m?: number;
  uav_reaction_time_s?: number;
  uav_deceleration_mps2?: number;
  ugv_min_gap_m?: number;
  ugv_reaction_time_s?: number;
  ugv_deceleration_mps2?: number;
}

export interface SimulationRunCreateRequest {
  algorithm_config_ids?: string[];
  random_seed?: number;
  scenario_version_id?: string;
  step_seconds?: number;
  speed_multiplier?: number;
  max_steps?: number;
  snapshot_interval_steps?: number;
  auto_run?: boolean;
  config?: TrafficSafetyConfig & Record<string, unknown>;
}
```

前端可以只发送用户真正修改过的高级参数。不要为了凑齐请求而重复发送所有默认值。

## 5. 前端界面设计要求

### 5.1 创建仿真页面

增加“动态安全模式”字段，建议使用分段控件而不是普通开关，因为它有三个状态：

```text
[安全托管] [只审计] [关闭预测]
```

对应值：

```text
安全托管 -> enforce
只审计   -> audit
关闭预测 -> off
```

建议辅助说明：

```text
安全托管：平台会主动减速或让行
只审计：记录风险但不干预，适合算法对比
关闭预测：不执行移动前冲突预测
```

高级参数区建议默认折叠，包含 3 个 UAV 参数和 3 个 UGV 参数，并提供“恢复默认值”。用户未展开或未修改时可以不传这些字段。

### 5.2 算法对比页面

创建基线 run 和外部算法 run 时，应统一使用：

```json
{
  "traffic_safety_mode": "audit"
}
```

同时保证场景版本、订单、随机种子、`step_seconds`、`max_steps` 和安全参数一致。否则对比结果没有可比性。

页面应分别展示：

- 预测冲突数：算法原始结果存在多少动态风险。
- 实际干预数：平台真正执行了多少次减速、悬停或让行。
- 移动后冲突数：最终状态安全检查发现的冲突。

不要只比较订单完成率和配送时间，否则碰撞较多但速度更快的算法可能看起来反而更好。

## 6. 道路关闭和恢复

UGV 动态绕行使用原有事件接口：

```http
POST /api/v1/simulation-runs/{run_id}/events
Content-Type: application/json
```

关闭道路：

```json
{
  "event_type": "road_closure",
  "scheduled_time": 20,
  "payload": {
    "road_id": "road-id"
  }
}
```

恢复道路：

```json
{
  "event_type": "road_reopen",
  "scheduled_time": 40,
  "payload": {
    "road_id": "road-id"
  }
}
```

道路下拉框的数据来自：

```http
GET /api/v1/scenarios/{scenario_id}/objects
```

读取响应中的 `roads`。模板场景当前默认没有单行道；只有道路对象包含以下属性时才是单行道：

```json
{
  "properties": {
    "one_way": true
  }
}
```

## 7. 实时事件展示

WebSocket 地址不变：

```text
ws://{host}/ws/simulation-runs/{run_id}
```

前端在 `simulation_event` 消息中识别以下新增事件：

| event_type | 含义 | 建议展示 |
| --- | --- | --- |
| `air_traffic.speed_limited` | 平台实际降低 UAV 速度 | 黄色提示 |
| `air_traffic.vehicle_hovered` | 平台让 UAV 悬停 | 等待/悬停状态 |
| `air_traffic.collision_predicted` | `audit` 模式预测到 UAV 风险，但未干预 | 红色风险提示 |
| `ground_traffic.speed_limited` | 平台实际降低 UGV 速度 | 黄色提示 |
| `ground_traffic.vehicle_yielded` | 平台让 UGV 等待 | 等待/让行状态 |
| `ground_traffic.collision_predicted` | `audit` 模式预测到 UGV 风险，但未干预 | 红色风险提示 |
| `ground_traffic.route_invalidated` | 道路变化导致旧路线失效 | 清除旧路线 |
| `ground_traffic.route_replanned` | UGV 已生成新路线 | 绘制新路线 |

`collision_predicted` 的 payload 主要包含：

```json
{
  "task_id": "task-id",
  "order_id": "order-id",
  "vehicle_id": "vehicle-id",
  "related_vehicle_id": "other-vehicle-id",
  "reason": "predicted_trajectory_conflict",
  "recommended_action": "hover",
  "safety_mode": "audit",
  "travelled_m": 20
}
```

部分交接事件可能不包含 `order_id` 或 `travelled_m`，前端应按可选字段处理。

## 8. 结果指标

查询接口不变：

```http
GET /api/v1/simulation-runs/{run_id}/results
```

从响应的 `metrics` 数组读取：

| name | 含义 |
| --- | --- |
| `uav_predicted_conflict_count` | 当前 tick 预测到的 UAV 动态冲突次数 |
| `ugv_predicted_conflict_count` | 当前 tick 预测到的 UGV 动态冲突次数 |
| `uav_collision_prevention_count` | 当前 tick 平台实际干预并避免的 UAV 风险次数 |
| `ugv_collision_prevention_count` | 当前 tick 平台实际干预并避免的 UGV 风险次数 |
| `uav_yield_count` | 当前 tick UAV 悬停次数 |
| `ugv_yield_count` | 当前 tick UGV 让行次数 |
| `ugv_reroute_count` | 当前 tick UGV 重新规划次数 |
| `conflict_count` | 移动后安全检查发现的车辆间距冲突数 |

指标每个 tick 保存一条。计算整次运行总数时应按名称求和：

```ts
export function sumMetric(
  metrics: Array<{ name: string; value: number }>,
  name: string,
): number {
  return metrics
    .filter((item) => item.name === name)
    .reduce((total, item) => total + item.value, 0);
}
```

模式与指标的关系：

| 模式 | predicted_conflict_count | collision_prevention_count / yield_count |
| --- | --- | --- |
| `enforce` | 记录预测风险 | 记录平台实际干预 |
| `audit` | 记录预测风险 | 为 0，因为平台没有干预 |
| `off` | 为 0，因为没有运行预测 | 为 0 |

## 9. 前端最小改动清单

前端完成以下内容即可接入本次后端功能：

1. 创建仿真页面增加 `traffic_safety_mode` 三段式选择器。
2. 默认选择 `enforce`；算法对比流程推荐选择 `audit`。
3. 将选择值放入创建仿真请求的 `config`。
4. 可选增加“高级避碰参数”，不填写时不发送，使用后端默认值。
5. 结果页增加预测冲突、实际干预、悬停/让行和重规划统计。
6. 实时地图按需处理新增的 `air_traffic.*` 和 `ground_traffic.*` 事件。
7. 如果需要模拟道路故障，在事件面板增加关闭道路和恢复道路操作。

最小请求代码：

```ts
const response = await fetch(
  `${apiBase}/api/v1/scenarios/${scenarioId}/simulation-runs`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      algorithm_config_ids: selectedAlgorithmConfigIds,
      random_seed: randomSeed,
      step_seconds: 1,
      max_steps: 1000,
      auto_run: false,
      config: {
        traffic_safety_mode: safetyMode,
      },
    }),
  },
);

if (!response.ok) {
  const body = await response.json();
  throw new Error(body?.detail?.message ?? "创建仿真失败");
}
```

## 10. 联调验收

1. 不传 `traffic_safety_mode` 创建仿真，确认返回的 `run.config.traffic_safety_mode` 为 `enforce`。
2. 传 `audit` 创建仿真，确认返回值中仍为 `audit`。
3. 传非法值，例如 `unknown`，确认后端返回 `400 SIMULATION_ERROR`。
4. 构造存在交叉路线的 UAV/UGV 场景，在 `enforce` 下确认出现限速、悬停或让行事件。
5. 使用相同场景改为 `audit`，确认出现 `collision_predicted`，且车辆仍按原路线推进。
6. 查询 `/results`，确认 `audit` 下 `*_predicted_conflict_count` 有值，而 `*_collision_prevention_count` 为 0。
7. 不传六个高级参数重复运行，确认后端正常使用默认值。

