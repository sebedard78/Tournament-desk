/**
 * Freebuff Sites realtime: a small WebSocket client for leaderboard pings.
 *
 * The browser asks this site for a one-use ticket, then opens the socket the
 * ticket names. The ticket route needs a signed-in Freebuff user for live
 * refresh; without it the leaderboard reads only when it opens. Sockets
 * renew shortly before they expire, and reconnect with a growing delay.
 */

export type RealtimeStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "unauthorized"
  | "closed";

export type RealtimeMessage = {
  type: string;
  event?: string;
  data?: unknown;
  [key: string]: unknown;
};

type Ticket = { websocketUrl: string; expiresInMs?: number };

export function connectRealtime({
  room,
  onMessage = () => {},
  onStatus = () => {},
  ticketUrl = "/api/realtime/ticket",
}: {
  room: string;
  onMessage?: (message: RealtimeMessage) => void;
  onStatus?: (status: RealtimeStatus) => void;
  ticketUrl?: string;
}): { close: () => void } {
  const endpoint = new URL(ticketUrl, window.location.href);
  if (endpoint.origin !== window.location.origin) {
    throw new Error("The realtime ticket endpoint must be same-origin.");
  }

  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let renewal: ReturnType<typeof setTimeout> | undefined;
  let pending: AbortController | undefined;
  let stopped = false;
  let retry = 0;

  const retire = (connection: WebSocket | undefined) => {
    clearTimeout(renewal);
    renewal = undefined;
    if (!connection) return;
    connection.onmessage = connection.onclose = connection.onerror = null;
    if (socket === connection) socket = undefined;
    try {
      connection.close(1000, "Authorization renewal");
    } catch {
      // Already closed.
    }
  };

  const schedule = () => {
    clearTimeout(timer);
    if (stopped) return;
    const delay = Math.min(30_000, 500 * 2 ** Math.min(retry++, 6)) * (0.5 + Math.random());
    timer = setTimeout(() => {
      timer = undefined;
      void open();
    }, delay);
  };

  async function open(): Promise<void> {
    if (stopped || pending) return;
    onStatus("connecting");
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room }),
        signal: controller.signal,
      });
      if (stopped) return;
      if (response.status === 401 || response.status === 403) {
        stopped = true;
        onStatus("unauthorized");
        return;
      }
      if (!response.ok) throw new Error("Ticket request failed.");
      const ticket = (await response.json()) as Ticket;
      if (stopped || typeof ticket.websocketUrl !== "string") return;

      const connection = new WebSocket(ticket.websocketUrl);
      socket = connection;
      connection.onmessage = ({ data }) => {
        if (stopped || socket !== connection) return;
        let message: RealtimeMessage;
        try {
          message = JSON.parse(String(data)) as RealtimeMessage;
        } catch {
          return;
        }
        if (message.type === "ready") {
          retry = 0;
          clearTimeout(renewal);
          const expiresInMs = Number.isFinite(message.expiresInMs)
            ? Math.max(1_000, Math.min(300_000, Number(message.expiresInMs)))
            : 300_000;
          const delay = Math.max(250, expiresInMs - 500 - Math.random() * 500);
          renewal = setTimeout(() => {
            if (stopped || socket !== connection) return;
            retire(connection);
            void open();
          }, delay);
          onStatus("connected");
        }
        onMessage(message);
      };
      connection.onclose = () => {
        if (stopped || socket !== connection) return;
        retire(connection);
        onStatus("disconnected");
        schedule();
      };
      connection.onerror = () => {
        if (stopped || socket !== connection) return;
        retire(connection);
        onStatus("disconnected");
        schedule();
      };
    } catch {
      if (!stopped) {
        onStatus("disconnected");
        schedule();
      }
    } finally {
      clearTimeout(timeout);
      if (pending === controller) pending = undefined;
    }
  }

  void open();

  return {
    close() {
      stopped = true;
      clearTimeout(timer);
      pending?.abort();
      retire(socket);
      onStatus("closed");
    },
  };
}
