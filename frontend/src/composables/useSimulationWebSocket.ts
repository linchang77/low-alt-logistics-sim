/**
 * 仿真 WebSocket 连接管理
 *
 * 连接后端 `/ws/simulation-runs/{run_id}`，接收后端主动推送的
 * `simulation_tick` / `simulation_status` 消息并转发给 simulationStore。
 *
 * 后端消息信封格式：{ type, run_id, sequence, timestamp, payload }
 * 心跳：前端每 25s 发送 { type: 'ping' }，后端响应 { type: 'pong' }。
 *
 * 与通用 useWebSocket.ts 的区别：本 composable 直接按后端信封格式
 * 解析（type / sequence 字段），并绑定 simulationStore。
 */
import { ref, onUnmounted } from 'vue';
import { useSimulationStore } from '@stores/index';
import type {
  WsSimulationStatusMessage,
  WsSimulationTickMessage,
  WsSimulationMetricsMessage,
} from '@/types/index';

const WS_BASE_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8000/ws';
const HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_RETRIES = 5;
const RETRY_BASE_DELAY_MS = 1_000;

export function useSimulationWebSocket() {
  const simStore = useSimulationStore();

  const isConnected = ref(false);

  let ws: WebSocket | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryCount = 0;
  let currentRunId: string | null = null;

  function clearHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function clearReconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function startHeartbeat() {
    clearHeartbeat();
    heartbeatTimer = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  function openSocket() {
    if (!currentRunId) return;
    const url = `${WS_BASE_URL}/simulation-runs/${currentRunId}`;

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      isConnected.value = true;
      retryCount = 0;
      startHeartbeat();
    };

    ws.onmessage = (event: MessageEvent) => {
      let msg: WsSimulationStatusMessage | WsSimulationTickMessage | WsSimulationMetricsMessage;
      try {
        msg = JSON.parse(event.data);
      } catch {
        console.warn('[SimWS] 消息解析失败:', event.data);
        return;
      }
      if (msg.type === 'simulation_tick' || msg.type === 'simulation_status') {
        simStore.handleWsMessage(msg);
      } else if (msg.type === 'simulation_metrics') {
        simStore.handleMetricsMessage(msg.payload.metrics);
      }
    };

    ws.onerror = () => {
      // 错误由 onclose 统一处理
    };

    ws.onclose = () => {
      isConnected.value = false;
      clearHeartbeat();
      scheduleReconnect();
    };
  }

  function scheduleReconnect() {
    if (!currentRunId) return;
    if (retryCount >= MAX_RETRIES) {
      console.warn(`[SimWS] 已达最大重连次数 (${MAX_RETRIES})，停止重连`);
      return;
    }
    const delay = RETRY_BASE_DELAY_MS * Math.pow(2, retryCount);
    retryCount++;
    reconnectTimer = setTimeout(openSocket, delay);
  }

  /** 连接指定运行的实时推送 */
  function connect(runId: string) {
    disconnect();
    if (!runId) return;
    currentRunId = runId;
    retryCount = 0;
    openSocket();
  }

  /** 断开连接，停止心跳与重连 */
  function disconnect() {
    clearHeartbeat();
    clearReconnect();
    currentRunId = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // 连接可能已关闭
      }
      ws = null;
    }
    isConnected.value = false;
  }

  onUnmounted(() => disconnect());

  return { isConnected, connect, disconnect };
}
