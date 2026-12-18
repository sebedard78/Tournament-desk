export function createRealtimeTicket(
  env: unknown,
  options: {
    room: string;
    userId: string;
    origin: string;
    publish?: boolean;
    presence?: boolean;
  },
): Promise<{ websocketUrl: string; expiresInMs?: number }>;

export function publishRealtime(
  env: unknown,
  options: { room: string; event: string; data: unknown },
): Promise<void>;
