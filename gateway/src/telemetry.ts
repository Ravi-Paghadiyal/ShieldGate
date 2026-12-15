import { Server as SocketIOServer } from "socket.io";
import { prisma } from "./db";
import { TrafficEventPayload } from "./types";

export function recordTrafficEvent(
  io: SocketIOServer,
  payload: TrafficEventPayload,
  ownerUserId?: string
): void {
  if (ownerUserId) {
    io.to(`user:${ownerUserId}`).emit("traffic_event", payload);
  }

  void prisma.requestLog
    .create({
      data: {
        serviceSlug: payload.serviceSlug,
        apiKey: payload.apiKey,
        path: payload.path,
        method: payload.method,
        statusCode: payload.statusCode,
        remainingTokens: payload.remainingTokens,
        latencyMs: payload.latencyMs,
        algorithm: payload.algorithm,
        clientIp: payload.clientIp,
        timestamp: new Date(payload.timestamp),
      },
    })
    .catch((err: unknown) => {
      console.error(
        "[telemetry] Failed to persist RequestLog:",
        err instanceof Error ? err.message : err
      );
    });
}
