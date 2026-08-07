/** API 通用响应 */
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
  details?: ValidationErrorDetail[];
}

/** 422 校验错误详情 */
export interface ValidationErrorDetail {
  loc: string[];
  msg: string;
  type: string;
}

/** 分页请求参数 */
export interface PaginationParams {
  page: number;
  page_size: number;
}

/** 分页响应 */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

/** 导入预览响应 */
export interface ImportPreviewResponse {
  id: string;
  source_name: string;
  import_kind: 'objects' | 'orders' | 'vehicles' | 'scenario_package';
  counts: Record<string, number>;
  errors: ImportError[];
  valid: boolean;
}

/** 导入错误 */
export interface ImportError {
  row: number;
  field: string;
  message: string;
}

/** 导入确认响应（写入成功后返回） */
export interface ImportConfirmResponse {
  scenario_id?: string;
  created_count: number;
  message: string;
}

/** API 错误码映射 */
export const ErrorCodeMap: Record<number, string> = {
  400: '请求参数错误',
  401: '未授权，请检查登录状态',
  403: '无权限访问',
  404: '数据已被删除或不存在',
  409: '资源冲突',
  422: '数据校验失败',
  500: '服务器内部错误',
  502: '网关错误',
  503: '服务暂时不可用',
};

/** 后端业务错误码（v1.1 扩展） */
export const BusinessErrorCode: Record<string, string> = {
  VALIDATION_ERROR: '请求字段格式不对',
  RESOURCE_NOT_FOUND: '数据已被删除或不存在',
  SCENARIO_ERROR: '场景或地图对象不符合规则',
  ORDER_ERROR: '订单客户点、时间窗或状态不合法',
  SIMULATION_ERROR: '仿真状态变化不合法',
  IMPORT_ERROR: '导入文件不能确认',
  DATABASE_UNAVAILABLE: '数据库不可用',
  AIRSPACE_ERROR: '空域配置不符合规则',
  TASK_ERROR: '任务配置不符合规则',
};
