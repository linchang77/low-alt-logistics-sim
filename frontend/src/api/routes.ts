import client from './client';
import type { ApiResponse, RouteValidateRequest, RouteValidateResponse } from '@/types/index';

/** 路线预检 */
export function validateRoute(scenarioId: string, data: RouteValidateRequest) {
  return client.post<ApiResponse<RouteValidateResponse>>(
    `/scenarios/${scenarioId}/routes/validate`,
    data,
  );
}
