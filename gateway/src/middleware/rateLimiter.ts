import { NextFunction, Request, Response } from "express";
import { Server as SocketIOServer } from "socket.io";
import { prisma } from "../db";
import {
  getRedisRouteCacheKey,
  isRedisConnected,
  redis,
} from "../redis/client";
import { evaluateRateLimit } from "../redis/luaScripts";
import { getActiveAlgorithm } from "../state";
import { recordTrafficEvent } from "../telemetry";
import { CachedServiceRoute } from "../types";

const ROUTE_CACHE_TTL_SECONDS = 60;

export interface ProxyRequest extends Request {
  targetBaseUrl?: string;
}

function extractClientIp(req: Request): string {
  const forwardedFor = req.headers["x-forwarded-for"];
  if (typeof forwardedFor === "string" && forwardedFor.trim().length > 0) {
    return forwardedFor.split(",")[0].trim();
  }
  if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
    return forwardedFor[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

async function resolveServiceRoute(
  slug: string
): Promise<CachedServiceRoute | null> {
  const cacheKey = getRedisRouteCacheKey(slug);

  if (isRedisConnected) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as CachedServiceRoute;
      }
    } catch (err) {
      console.warn(
        "[gateway] Redis route cache read failed, falling back to PostgreSQL:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const route = await prisma.serviceRoute.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      targetBaseUrl: true,
      apiKey: true,
      maxRequests: true,
      windowSeconds: true,
      isActive: true,
    },
  });

  if (!route) {
    return null;
  }

  if (isRedisConnected) {
    try {
      await redis.set(
        cacheKey,
        JSON.stringify(route),
        "EX",
        ROUTE_CACHE_TTL_SECONDS
      );
    } catch (err) {
      console.warn(
        "[gateway] Redis route cache write failed:",
        err instanceof Error ? err.message : err
      );
    }
  }

  return route;
}

export function createRateLimiterMiddleware(io: SocketIOServer) {
  return async (
    req: ProxyRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const startTime = performance.now();
    const rawSlug = req.params.slug;
    const slug = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug;
    const targetPath = req.path || "/";
    const method = req.method;
    const clientIp = extractClientIp(req);
    const algorithm = getActiveAlgorithm();
    const apiKey = req.header("x-api-key")?.trim() ?? "";

    const measureLatency = (): number =>
      Number((performance.now() - startTime).toFixed(3));

    const emitAndLog = (statusCode: number, remainingTokens: number): void => {
      recordTrafficEvent(io, {
        serviceSlug: slug || "unknown",
        apiKey: apiKey || "anonymous",
        path: targetPath,
        method,
        statusCode,
        remainingTokens,
        latencyMs: measureLatency(),
        algorithm,
        clientIp,
        timestamp: new Date().toISOString(),
      });
    };

    if (!slug) {
      res.status(404).json({ error: "Service slug is required" });
      emitAndLog(404, 0);
      return;
    }

    let route: CachedServiceRoute | null;
    try {
      route = await resolveServiceRoute(slug);
    } catch (err) {
      console.error(
        `[gateway] Failed to resolve service route "${slug}":`,
        err instanceof Error ? err.message : err
      );
      res.status(500).json({ error: "Failed to resolve service route" });
      emitAndLog(500, 0);
      return;
    }

    if (!route) {
      res.status(404).json({ error: `Service route "${slug}" not found` });
      emitAndLog(404, 0);
      return;
    }

    if (!apiKey || apiKey !== route.apiKey) {
      res.status(401).json({ error: "Invalid or missing x-api-key header" });
      emitAndLog(401, 0);
      return;
    }

    if (!route.isActive) {
      res.status(403).json({ error: `Service route "${slug}" is disabled` });
      emitAndLog(403, 0);
      return;
    }

    let remainingTokens = route.maxRequests;

    if (!isRedisConnected) {
      res.setHeader("X-RateLimit-Mode", "FAIL-OPEN");
    } else {
      try {
        const result = await evaluateRateLimit(
          algorithm,
          slug,
          apiKey,
          route.maxRequests,
          route.windowSeconds
        );

        remainingTokens = result.remaining;
        res.setHeader("X-RateLimit-Limit", String(route.maxRequests));
        res.setHeader("X-RateLimit-Remaining", String(result.remaining));
        res.setHeader("X-RateLimit-Algorithm", algorithm);

        if (!result.allowed) {
          res.setHeader("Retry-After", String(result.retryAfterSeconds));
          res.status(429).json({
            error: "Too Many Requests",
            message: "Rate limit exceeded",
            serviceSlug: slug,
            retryAfterSeconds: result.retryAfterSeconds,
            limit: route.maxRequests,
            remaining: 0,
            algorithm,
          });
          emitAndLog(429, 0);
          return;
        }
      } catch (err) {
        console.warn(
          "[gateway] Redis evaluation failed, failing open:",
          err instanceof Error ? err.message : err
        );
        res.setHeader("X-RateLimit-Mode", "FAIL-OPEN");
      }
    }

    req.targetBaseUrl = route.targetBaseUrl;

    res.on("finish", () => {
      emitAndLog(res.statusCode, remainingTokens);
    });

    next();
  };
}
