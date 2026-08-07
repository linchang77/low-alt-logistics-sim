/**
 * API 响应解包工具
 *
 * 后端可能返回两种格式：
 * 1. 包裹格式：{ code: 0, message: "ok", data: {...} }
 * 2. 直接格式：{ items: [...], total: N } 或数组 [...]
 *
 * 此函数兼容两种格式，统一返回内层 data。
 */

/** 从 API 响应中解包数据（兼容包裹/直接两种格式） */
export function unwrapResponse<T>(resData: unknown): T {
  const body = resData as Record<string, unknown>;

  // 包裹格式：{ code, message, data }
  if (body && typeof body === 'object' && 'data' in body && 'code' in body) {
    return body.data as T;
  }

  // 直接格式：body 本身就是 data
  return body as T;
}

/** 从 API 响应中解包分页列表 */
export function unwrapPaginatedItems<T>(resData: unknown): T[] {
  const data = unwrapResponse<{ items?: T[] } | T[]>(resData);

  if (Array.isArray(data)) {
    return data;
  }

  return (data as { items?: T[] })?.items || [];
}
