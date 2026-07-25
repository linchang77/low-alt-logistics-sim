import { ref, onUnmounted } from 'vue';

export interface WebSocketOptions {
  /** 自动连接 */
  autoConnect?: boolean;
  /** 最大重连次数 */
  maxRetries?: number;
  /** 重连基础延迟（ms） */
  retryBaseDelay?: number;
  /** 心跳间隔（ms） */
  heartbeatInterval?: number;
  /** 消息分发处理器 */
  onMessage?: (topic: string, payload: unknown) => void;
}

const DEFAULT_OPTIONS: Required<WebSocketOptions> = {
  autoConnect: true,
  maxRetries: 5,
  retryBaseDelay: 1000,
  heartbeatInterval: 15000,
  onMessage: () => {},
};

export function useWebSocket(url: string, options: WebSocketOptions = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const ws = ref<WebSocket | null>(null);
  const isConnected = ref(false);
  const retryCount = ref(0);
  const lastSeq = ref(0);

  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  /** 连接 WebSocket */
  function connect() {
    if (ws.value?.readyState === WebSocket.OPEN) return;

    try {
      ws.value = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.value.onopen = () => {
      isConnected.value = true;
      retryCount.value = 0;
      startHeartbeat();
    };

    ws.value.onmessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        const { topic, seq, payload } = data;

        // 序号校验
        if (seq !== undefined && seq <= lastSeq.value) return;
        if (seq !== undefined) lastSeq.value = seq;

        opts.onMessage(topic, payload);
      } catch {
        console.warn('[WebSocket] 消息解析失败:', event.data);
      }
    };

    ws.value.onerror = () => {
      // 错误由 onclose 统一处理
    };

    ws.value.onclose = () => {
      isConnected.value = false;
      stopHeartbeat();
      scheduleReconnect();
    };
  }

  /** 指数退避重连 */
  function scheduleReconnect() {
    if (retryCount.value >= opts.maxRetries) {
      console.error(`[WebSocket] 已达最大重连次数 (${opts.maxRetries})，停止重连`);
      return;
    }
    const delay = opts.retryBaseDelay * Math.pow(2, retryCount.value);
    retryCount.value++;

    setTimeout(() => {
      connect();
    }, delay);
  }

  /** 发送消息 */
  function send(topic: string, payload: unknown) {
    if (!ws.value || ws.value.readyState !== WebSocket.OPEN) {
      console.warn('[WebSocket] 连接未就绪');
      return false;
    }
    ws.value.send(JSON.stringify({ topic, payload }));
    return true;
  }

  /** 心跳 */
  function startHeartbeat() {
    stopHeartbeat();
    heartbeatTimer = setInterval(() => {
      send('ping', { timestamp: Date.now() });
    }, opts.heartbeatInterval);
  }

  function stopHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  /** 断开连接 */
  function disconnect() {
    stopHeartbeat();
    retryCount.value = opts.maxRetries; // 阻止自动重连
    ws.value?.close();
    ws.value = null;
    isConnected.value = false;
  }

  // 自动连接
  if (opts.autoConnect) {
    connect();
  }

  onUnmounted(() => {
    disconnect();
  });

  return {
    ws,
    isConnected,
    retryCount,
    connect,
    disconnect,
    send,
  };
}
