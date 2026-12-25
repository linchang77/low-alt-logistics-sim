import axios, {
  type AxiosInstance,
  type AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { ElMessage } from 'element-plus';
import { ErrorCodeMap, BusinessErrorCode } from '@/types/api';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const REQUEST_TIMEOUT = 30_000;

/** 创建 axios 实例 */
const client: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: REQUEST_TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** 请求拦截器 */
client.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // 后续可在此添加 Token 等认证头
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  },
);

/** 响应拦截器 */
client.interceptors.response.use(
  (response: AxiosResponse) => {
    // DELETE 成功返回 204，无 JSON body，直接返回
    if (response.status === 204) {
      return { ...response, data: null };
    }
    return response;
  },
  (error: AxiosError<{ code?: string; message?: string; details?: Array<{ loc: string[]; msg: string }> }>) => {
    const status = error.response?.status;
    const serverCode = error.response?.data?.code;
    const serverMessage = error.response?.data?.message;

    // 422 校验错误：优先显示字段级错误
    if (status === 422) {
      const details = error.response?.data?.details;
      if (details && details.length > 0) {
        const fieldErrors = details
          .map((d) => {
            const field = d.loc?.slice(-1)[0] || '未知字段';
            return `${field}: ${d.msg}`;
          })
          .join('；');
        ElMessage.error(fieldErrors || serverMessage || '数据校验失败');
      } else {
        ElMessage.error(serverMessage || '数据校验失败');
      }
    } else if (serverCode && BusinessErrorCode[serverCode]) {
      // 业务错误码优先于 HTTP 状态码，展示可操作的中文提示。
      // 后端 message 会具体到哪个字段不合法（如 height_zones require valid
      // min_height_m and max_height_m），比通用文案有用得多，所以附在后面一起显示。
      const friendly = BusinessErrorCode[serverCode];
      ElMessage.error(
        serverMessage && serverMessage !== friendly ? `${friendly}：${serverMessage}` : friendly,
      );
    } else if (status && ErrorCodeMap[status]) {
      ElMessage.error(serverMessage || ErrorCodeMap[status]);
    } else if (error.code === 'ECONNABORTED') {
      ElMessage.error('请求超时，请检查网络连接');
    } else if (!error.response) {
      ElMessage.error('网络连接失败，请检查后端服务是否启动');
    } else {
      ElMessage.error(serverMessage || '请求失败，请稍后重试');
    }

    return Promise.reject(error);
  },
);

export default client;
