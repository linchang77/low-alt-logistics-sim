import client from './client';
import type {
  ApiResponse,
  JsonSchema,
  UserAlgorithm,
  UserAlgorithmCreate,
  UserAlgorithmUpdate,
  UserAlgorithmContract,
} from '@/types/index';
import { EMPTY_PARAMETER_SCHEMA } from '@/types/index';

const BASE = '/user-algorithms';

/** 获取用户算法五类契约（类别、参考算法、输入输出 schema） */
export function getUserAlgorithmContracts() {
  return client.get<ApiResponse<UserAlgorithmContract[]>>('/user-algorithm-contracts');
}

/** 创建用户算法（JSON body，用于源码粘贴 / 外部 HTTP 服务） */
export function createUserAlgorithm(data: UserAlgorithmCreate) {
  return client.post<ApiResponse<UserAlgorithm>>(BASE, data);
}

/** 上传 .py 文件创建用户算法（multipart/form-data） */
export function uploadUserAlgorithmFile(payload: {
  file: File;
  name: string;
  category: string;
  version?: string;
  title: string;
  description?: string;
  parameter_schema?: JsonSchema;
}) {
  const formData = buildUploadFormData(payload);
  return client.post<ApiResponse<UserAlgorithm>>(`${BASE}/upload`, formData, {
    headers: { 'Content-Type': undefined },
  });
}

/** 上传 Docker 镜像 .tar 创建用户算法（multipart/form-data） */
export function uploadUserAlgorithmImage(payload: {
  file: File;
  name: string;
  category: string;
  version?: string;
  title: string;
  description?: string;
  parameter_schema?: JsonSchema;
}) {
  const formData = buildUploadFormData(payload);
  return client.post<ApiResponse<UserAlgorithm>>(`${BASE}/upload-image`, formData, {
    headers: { 'Content-Type': undefined },
  });
}

/** 用户算法列表（可按类别 / 状态过滤） */
export function getUserAlgorithms(params?: { category?: string; status?: string }) {
  return client.get<ApiResponse<UserAlgorithm[]>>(BASE, { params });
}

/** 用户算法详情 */
export function getUserAlgorithm(algorithmId: string) {
  return client.get<ApiResponse<UserAlgorithm>>(`${BASE}/${algorithmId}`);
}

/** 编辑用户算法 */
export function updateUserAlgorithm(algorithmId: string, data: UserAlgorithmUpdate) {
  return client.patch<ApiResponse<UserAlgorithm>>(`${BASE}/${algorithmId}`, data);
}

/** 校验用户算法（draft → validating → ready | invalid） */
export function validateUserAlgorithm(algorithmId: string) {
  return client.post<ApiResponse<UserAlgorithm>>(`${BASE}/${algorithmId}/validate`);
}

/** 删除用户算法（返回 204） */
export function deleteUserAlgorithm(algorithmId: string) {
  return client.delete<null>(`${BASE}/${algorithmId}`);
}

/** 组装上传表单字段（upload / upload-image 共用，parameter_schema 为 JSON 字符串） */
function buildUploadFormData(payload: {
  file: File;
  name: string;
  category: string;
  version?: string;
  title: string;
  description?: string;
  parameter_schema?: JsonSchema;
}) {
  const formData = new FormData();
  formData.append('file', payload.file);
  formData.append('name', payload.name);
  formData.append('category', payload.category);
  formData.append('version', payload.version ?? '1.0.0');
  formData.append('title', payload.title);
  formData.append('description', payload.description ?? '');
  formData.append(
    'parameter_schema',
    JSON.stringify(payload.parameter_schema ?? EMPTY_PARAMETER_SCHEMA),
  );
  return formData;
}
