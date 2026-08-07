import client from './client';
import type { ApiResponse, Order } from '@/types/index';

function orderBase(scenarioId: string) {
  return `/scenarios/${scenarioId}/orders`;
}

/** 获取场景下所有订单 */
export function getOrders(scenarioId: string) {
  return client.get<ApiResponse<Order[]>>(orderBase(scenarioId));
}

/** 新增订单 */
export function createOrder(scenarioId: string, data: Record<string, unknown>) {
  return client.post<ApiResponse<Order>>(orderBase(scenarioId), data);
}

/** 修改订单 */
export function updateOrder(scenarioId: string, orderId: string, data: Record<string, unknown>) {
  return client.patch<ApiResponse<Order>>(`${orderBase(scenarioId)}/${orderId}`, data);
}

/** 删除订单 */
export function deleteOrder(scenarioId: string, orderId: string) {
  return client.delete<null>(`${orderBase(scenarioId)}/${orderId}`);
}
