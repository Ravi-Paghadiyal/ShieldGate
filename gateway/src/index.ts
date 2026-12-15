import http, { ServerResponse } from "http";
import cors from "cors";
import dotenv from "dotenv";
import express, { Request, Response } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import { Server as SocketIOServer } from "socket.io";
import { prisma } from "./db";
import { verifyAuthToken } from "./middleware/auth";
import {
  createRateLimiterMiddleware,
  ProxyRequest,
} from "./middleware/rateLimiter";
import { redis } from "./redis/client";
import { createAdminRouter } from "./routes/admin";
import { createAuthRouter } from "./routes/auth";
import { getActiveAlgorithm } from "./state";

dotenv.config();

const PORT = Number(process.env.PORT) || 4000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

const app = express();
app.set("trust proxy", true);

const server = http.createServer(app);

const io = new SocketIOServer(server, {
  cors: {
    origin: CORS_ORIGIN,
    methods: ["GET", "POST", "PATCH", "DELETE"],
  },
});

io.use((socket, next) => {
  const token =
    typeof socket.handshake.auth?.token === "string"
      ? socket.handshake.auth.token
      : null;

  if (!token) {
    next(new Error("Unauthorized: missing token"));
    return;
  }

  const user = verifyAuthToken(token);
  if (!user) {
    next(new Error("Unauthorized: invalid token"));
    return;
  }

  socket.data.userId = user.id;
  next();
});

io.on("connection", (socket) => {
  const userId = socket.data.userId as string | undefined;
  if (userId) {
    void socket.join(`user:${userId}`);
  }

  socket.emit("algorithm_changed", {
    algorithm: getActiveAlgorithm(),
    activeAlgorithm: getActiveAlgorithm(),
  });
});

app.use(
  cors({
    origin: CORS_ORIGIN,
    exposedHeaders: [
      "X-RateLimit-Limit",
      "X-RateLimit-Remaining",
      "X-RateLimit-Algorithm",
      "X-RateLimit-Mode",
      "X-RateLimit-Ban",
      "Retry-After",
    ],
  })
);

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/auth", express.json(), createAuthRouter());
app.use("/admin", express.json(), createAdminRouter(io));

const dynamicProxy = createProxyMiddleware<ProxyRequest, Response>({
  target: "http://localhost",
  changeOrigin: true,
  router: (req) => {
    if (!req.targetBaseUrl) {
      throw new Error("Missing resolved targetBaseUrl on request");
    }
    return req.targetBaseUrl;
  },
  on: {
    error: (err, _req, res) => {
      console.error("[proxy] Upstream error:", err.message);
      if (res instanceof ServerResponse && !res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "Bad Gateway",
            message: "Target upstream service failed to respond",
          })
        );
      }
    },
  },
});

app.use("/proxy/:slug", createRateLimiterMiddleware(io), dynamicProxy);

server.listen(PORT, () => {
  console.log(`[gateway] ShieldGate running on http://localhost:${PORT}`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[gateway] Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    try {
      await prisma.$disconnect();
      redis.disconnect();
    } finally {
      process.exit(0);
    }
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
