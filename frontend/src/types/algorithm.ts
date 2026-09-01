/**
 * 算法集成模块类型
 * 对齐后端 app/application.py 的 Pydantic 模型，以及《前后端对接文档 v1.3 算法集成模块》
 */

/** 算法类别（目录 / 诊断 / 配置中的 category 为自由字符串，含兼容类别 routing） */
export type AlgorithmCategory =
  | 'assignment'
  | 'uav_path'
  | 'ugv_path'
  | 'coordination'
  | 'safety'
  | 'routing';

/** 用户算法可选的五类（后端正则强约束，不含兼容类别 routing） */
export type UserAlgorithmCategory = Exclude<AlgorithmCategory, 'routing'>;

/** 用户算法执行方式 */
export type UserAlgorithmExecutionType = 'python_source' | 'container_image' | 'http_service';

/** 用户算法校验状态 */
export type UserAlgorithmStatus = 'draft' | 'validating' | 'ready' | 'invalid';

// ===== JSON Schema（parameter_schema 与动态参数表单共用） =====

/** JSON Schema 根对象（算法参数定义） */
export interface JsonSchema {
  type: 'object';
  properties?: Record<string, ParameterProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

/** 单个参数属性定义（动态表单据此生成控件） */
export interface ParameterProperty {
  type?: 'number' | 'integer' | 'string' | 'boolean' | 'array' | 'object';
  default?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minLength?: number;
  maxLength?: number;
  enum?: unknown[];
  title?: string;
  description?: string;
}

/** 空参数定义（用户选择「无参数」时提交） */
export const EMPTY_PARAMETER_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};

// ===== 固定算法目录 =====

/** 算法目录条目（GET /algorithms，后端 AlgorithmDefinitionView） */
export interface AlgorithmDefinition {
  name: string;
  category: string;
  version: string;
  title: string;
  description: string;
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown>;
  parameter_schema: JsonSchema;
  default_timeout_seconds: number;
}

// ===== 场景算法配置 =====

/** 新增算法配置请求体（后端 AlgorithmInput） */
export interface AlgorithmInput {
  category: string;
  name: string;
  version?: string;
  parameters?: Record<string, unknown>;
  enabled?: boolean;
}

/** 场景算法配置（后端 AlgorithmConfig） */
export interface AlgorithmConfig extends AlgorithmInput {
  id: string;
  scenario_id: string;
}

/** 修改算法配置请求体（后端 AlgorithmUpdate，全字段可选） */
export interface AlgorithmUpdate {
  category?: string;
  name?: string;
  version?: string;
  parameters?: Record<string, unknown>;
  enabled?: boolean;
}

// ===== 算法调用 =====

/** 算法调用请求体（后端 AlgorithmInvocationRequest） */
export interface AlgorithmInvocationRequest {
  config_id?: string | null;
  category?: string | null;
  name?: string | null;
  version?: string | null;
  parameters?: Record<string, unknown>;
  input?: Record<string, unknown>;
  timeout_seconds?: number | null;
  run_id?: string | null;
}

/** 算法调用结果（后端 AlgorithmInvocationResult） */
export interface AlgorithmInvocationResult {
  status: string;
  category: string;
  name: string;
  version: string;
  duration_ms: number;
  output: Record<string, unknown>;
  logs?: string | null;
}

// ===== 算法诊断 =====

/** 算法诊断记录（后端 AlgorithmDiagnostic） */
export interface AlgorithmDiagnostic {
  id: string;
  scenario_id: string;
  run_id?: string | null;
  config_id?: string | null;
  category: string;
  name: string;
  version: string;
  status: string;
  duration_ms: number;
  input_summary: Record<string, unknown>;
  output_summary: Record<string, unknown>;
  error_code?: string | null;
  error_message?: string | null;
  error_trace?: string | null;
  created_at: string;
}

// ===== 用户算法（自定义算法导入） =====

/** 用户算法五类契约（GET /user-algorithm-contracts） */
export interface UserAlgorithmContract {
  category: string;
  reference_algorithm: string;
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown>;
}

/** 创建用户算法请求体（后端 UserAlgorithmCreate） */
export interface UserAlgorithmCreate {
  name: string;
  category: UserAlgorithmCategory;
  version?: string;
  title: string;
  description?: string;
  execution_type?: UserAlgorithmExecutionType;
  source_code?: string;
  container_image?: string | null;
  http_url?: string | null;
  parameter_schema?: JsonSchema;
}

/** 编辑用户算法请求体（后端 UserAlgorithmUpdate，全字段可选） */
export interface UserAlgorithmUpdate {
  name?: string;
  category?: UserAlgorithmCategory;
  version?: string;
  title?: string;
  description?: string;
  execution_type?: UserAlgorithmExecutionType;
  source_code?: string | null;
  container_image?: string | null;
  http_url?: string | null;
  parameter_schema?: JsonSchema | null;
}

/** 用户算法（后端 UserAlgorithmView） */
export interface UserAlgorithm {
  id: string;
  name: string;
  category: string;
  version: string;
  title: string;
  description: string;
  execution_type: UserAlgorithmExecutionType;
  source_code: string;
  container_image?: string | null;
  http_url?: string | null;
  parameter_schema: JsonSchema;
  status: UserAlgorithmStatus;
  validation_error?: string | null;
  created_at: string;
  updated_at: string;
}
