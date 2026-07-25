/** 算法类别 */
export type AlgorithmCategory =
  | 'routing'
  | 'task_assignment'
  | 'uav_ugv_handover'
  | 'conflict_detection';

/** 算法元数据 */
export interface AlgorithmMeta {
  id: string;
  name: string;
  category: AlgorithmCategory;
  description: string;
  enabled: boolean;
  parameters: AlgorithmParameter[];
  version: string;
}

/** 算法参数定义 */
export interface AlgorithmParameter {
  name: string;
  label: string;
  type: 'number' | 'string' | 'boolean' | 'select' | 'range';
  default: unknown;
  options?: { label: string; value: unknown }[];
  min?: number;
  max?: number;
  step?: number;
  description?: string;
}

/** 算法运行结果 */
export interface AlgorithmResult {
  id: string;
  algorithm_id: string;
  run_id: string;
  execution_time_ms: number;
  success: boolean;
  output?: unknown;
  error?: string;
  diagnostics: AlgorithmDiagnostics;
}

/** 算法诊断信息 */
export interface AlgorithmDiagnostics {
  input_summary: string;
  output_summary: string;
  intermediate_steps: number;
  memory_usage_mb?: number;
  warnings: string[];
}
