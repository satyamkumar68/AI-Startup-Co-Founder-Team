import type { WebSocketEvent } from '../types';

export interface RunSocketHandlers {
  onEvent: (event: WebSocketEvent) => void;
  onOpen: () => void;
  reconcile: () => void;
}

export function watchRun(url: string, runId: string, handlers: RunSocketHandlers) {
  let socket: WebSocket | undefined;
  let stopped = false;
  let retry = 1000;
  let retryTimer: number | undefined;
  let heartbeat: number | undefined;
  const latest = new Map<string, number>();

  function reconnect() {
    if (stopped || retryTimer !== undefined) return;
    window.clearTimeout(heartbeat);
    const previous = socket;
    socket = undefined;
    previous?.close();
    handlers.reconcile();
    retryTimer = window.setTimeout(() => {
      retryTimer = undefined;
      connect();
    }, retry);
    retry = Math.min(15000, retry * 2);
  }

  function connect() {
    if (stopped) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      reconnect();
      return;
    }
    socket = ws;
    heartbeat = window.setTimeout(reconnect, 10000);
    function schedulePing() {
      window.clearTimeout(heartbeat);
      heartbeat = window.setTimeout(() => {
        if (socket !== ws || ws.readyState !== WebSocket.OPEN) return reconnect();
        heartbeat = window.setTimeout(reconnect, 10000);
        ws.send('ping');
      }, 20000);
    }
    ws.onopen = () => {
      if (socket !== ws) return;
      schedulePing();
      handlers.onOpen();
      handlers.reconcile();
    };
    ws.onmessage = (message) => {
      if (socket !== ws) return;
      let event: WebSocketEvent;
      try {
        event = JSON.parse(message.data);
      } catch {
        return;
      }
      if (!event?.type || (event.run_id && event.run_id !== runId)) return;
      retry = 1000;
      schedulePing();
      if (event.type === 'pong') {
        if (event.status && !['running', 'queued', 'awaiting_approval'].includes(event.status)) handlers.reconcile();
        return;
      }
      if (event.stream_id && event.event_id !== undefined) {
        if (event.event_id <= (latest.get(event.stream_id) ?? 0)) return;
        latest.set(event.stream_id, event.event_id);
      }
      handlers.onEvent(event);
    };
    ws.onerror = ws.onclose = () => {
      if (socket === ws) reconnect();
    };
  }
  connect();
  return () => {
    stopped = true;
    window.clearTimeout(heartbeat);
    window.clearTimeout(retryTimer);
    const previous = socket;
    socket = undefined;
    previous?.close();
  };
}
