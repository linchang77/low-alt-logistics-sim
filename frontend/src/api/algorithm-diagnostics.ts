import client from './client';
import type { ApiResponse, AlgorithmDiagnostic } from '@/types/index';

function diagnosticsBase(scenarioId: string) {
  return `/scenarios/${scenarioId}/algorithm-diagnostics`;
}

export interface DiagnosticsQuery {
  run_id?: string;
  status?: 'succeeded' | 'failed';
  category?: string;
  limit?: number;
}

/** 算法诊断列表（按 created_at 倒序） */
export function getAlgorithmDiagnostics(scenarioId: string, query: DiagnosticsQuery = {}) {
  return client.get<ApiResponse<AlgorithmDiagnostic[]>>(diagnosticsBase(scenarioId), {
    params: query,
  });
}

/** 算法诊断详情 */
export function getAlgorithmDiagnostic(scenarioId: string, diagnosticId: string) {
  return client.get<ApiResponse<AlgorithmDiagnostic>>(
    `${diagnosticsBase(scenarioId)}/${diagnosticId}`,
  );
}
