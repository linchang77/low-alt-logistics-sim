import client from './client';
import type { ApiResponse, Vehicle, CreateVehicleRequest } from '@/types/index';

function vehicleBase(scenarioId: string) {
  return `/scenarios/${scenarioId}/vehicles`;
}

/** 获取场景下所有车辆 */
export function getVehicles(scenarioId: string) {
  return client.get<ApiResponse<Vehicle[]>>(vehicleBase(scenarioId));
}

/** 新增车辆 */
export function createVehicle(scenarioId: string, data: CreateVehicleRequest) {
  return client.post<ApiResponse<Vehicle>>(vehicleBase(scenarioId), data);
}

/** 修改车辆 */
export function updateVehicle(
  scenarioId: string,
  vehicleId: string,
  data: Partial<CreateVehicleRequest>,
) {
  return client.patch<ApiResponse<Vehicle>>(`${vehicleBase(scenarioId)}/${vehicleId}`, data);
}

/** 删除车辆 */
export function deleteVehicle(scenarioId: string, vehicleId: string) {
  return client.delete<null>(`${vehicleBase(scenarioId)}/${vehicleId}`);
}
