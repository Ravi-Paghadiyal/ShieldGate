import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { Request, Response, Router } from "express";
import { Server as SocketIOServer } from "socket.io";
import { prisma } from "../db";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  flushRateLimitKeys,
  invalidateRouteCache,
  isRedisConnected,
  listBannedClientsForSlugs,
  unbanClient,
} from "../redis/client";
import {
  getActiveAlgorithm,
  isValidAlgorithm,
  setActiveAlgorithm,
} from "../state";
import { VALID_ALGORITHMS } from "../types";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function getParamId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

function normalizeTargetBaseUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function generateLiveApiKey(): string {
  return `sg_live_${crypto.randomBytes(16).toString("hex")}`;
}

export function createAdminRouter(io: SocketIOServer): Router {
  const router = Router();

  router.use(requireAuth);

  router.get("/status", (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      gateway: "online",
      redisConnected: isRedisConnected,
      activeAlgorithm: getActiveAlgorithm(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  router.post("/algorithm", (req: AuthenticatedRequest, res: Response) => {
    const { algorithm } = req.body as { algorithm?: unknown };

    if (!isValidAlgorithm(algorithm)) {
      res.status(400).json({
        error: `Invalid algorithm. Expected one of: ${VALID_ALGORITHMS.join(", ")}`,
      });
      return;
    }

    setActiveAlgorithm(algorithm);
    io.emit("algorithm_changed", {
      algorithm,
      activeAlgorithm: algorithm,
    });

    res.json({
      activeAlgorithm: algorithm,
    });
  });

  router.get("/services", async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    try {
      const services = await prisma.serviceRoute.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      });
      res.json({ services });
    } catch (err) {
      console.error("[admin] Failed to list service routes:", err);
      res.status(500).json({ error: "Failed to fetch service routes" });
    }
  });

  router.post("/services", async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const {
      name,
      slug,
      targetBaseUrl,
      apiKey,
      maxRequests,
      windowSeconds,
      isActive,
    } = req.body as {
      name?: unknown;
      slug?: unknown;
      targetBaseUrl?: unknown;
      apiKey?: unknown;
      maxRequests?: unknown;
      windowSeconds?: unknown;
      isActive?: unknown;
    };

    if (typeof name !== "string" || name.trim().length === 0) {
      res.status(400).json({ error: "name must be a non-empty string" });
      return;
    }

    if (typeof slug !== "string" || !SLUG_REGEX.test(slug.trim().toLowerCase())) {
      res.status(400).json({
        error:
          "slug must be a lowercase alphanumeric URL slug (e.g., products-service)",
      });
      return;
    }

    const normalizedUrl = normalizeTargetBaseUrl(targetBaseUrl);
    if (!normalizedUrl) {
      res.status(400).json({
        error: "targetBaseUrl must be a valid http:// or https:// URL",
      });
      return;
    }

    if (!isPositiveInteger(maxRequests)) {
      res
        .status(400)
        .json({ error: "maxRequests must be a positive integer" });
      return;
    }

    if (!isPositiveInteger(windowSeconds)) {
      res
        .status(400)
        .json({ error: "windowSeconds must be a positive integer" });
      return;
    }

    if (isActive !== undefined && typeof isActive !== "boolean") {
      res.status(400).json({ error: "isActive must be a boolean" });
      return;
    }

    let finalApiKey: string;
    if (apiKey !== undefined) {
      if (typeof apiKey !== "string" || !apiKey.trim().startsWith("sg_live_")) {
        res.status(400).json({
          error: "apiKey must be a string prefixed with sg_live_",
        });
        return;
      }
      finalApiKey = apiKey.trim();
    } else {
      finalApiKey = generateLiveApiKey();
    }

    const normalizedSlug = slug.trim().toLowerCase();

    try {
      const service = await prisma.serviceRoute.create({
        data: {
          userId,
          name: name.trim(),
          slug: normalizedSlug,
          targetBaseUrl: normalizedUrl,
          apiKey: finalApiKey,
          maxRequests,
          windowSeconds,
          isActive: isActive ?? true,
        },
      });

      await invalidateRouteCache(service.slug);
      res.status(201).json({ service });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        res.status(409).json({
          error: "A service route with this slug or apiKey already exists",
        });
        return;
      }
      console.error("[admin] Failed to create service route:", err);
      res.status(500).json({ error: "Failed to create service route" });
    }
  });

  router.patch(
    "/services/:id",
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const id = getParamId(req);
      const {
        name,
        slug,
        targetBaseUrl,
        apiKey,
        regenerateKey,
        maxRequests,
        windowSeconds,
        isActive,
      } = req.body as {
        name?: unknown;
        slug?: unknown;
        targetBaseUrl?: unknown;
        apiKey?: unknown;
        regenerateKey?: unknown;
        maxRequests?: unknown;
        windowSeconds?: unknown;
        isActive?: unknown;
      };

      const existing = await prisma.serviceRoute.findFirst({
        where: { id, userId },
      });
      if (!existing) {
        res.status(404).json({ error: "Service route not found" });
        return;
      }

      const data: Prisma.ServiceRouteUpdateInput = {};

      if (name !== undefined) {
        if (typeof name !== "string" || name.trim().length === 0) {
          res.status(400).json({ error: "name must be a non-empty string" });
          return;
        }
        data.name = name.trim();
      }

      if (slug !== undefined) {
        if (
          typeof slug !== "string" ||
          !SLUG_REGEX.test(slug.trim().toLowerCase())
        ) {
          res.status(400).json({
            error:
              "slug must be a lowercase alphanumeric URL slug (e.g., products-service)",
          });
          return;
        }
        data.slug = slug.trim().toLowerCase();
      }

      if (targetBaseUrl !== undefined) {
        const normalizedUrl = normalizeTargetBaseUrl(targetBaseUrl);
        if (!normalizedUrl) {
          res.status(400).json({
            error: "targetBaseUrl must be a valid http:// or https:// URL",
          });
          return;
        }
        data.targetBaseUrl = normalizedUrl;
      }

      if (regenerateKey === true) {
        data.apiKey = generateLiveApiKey();
      } else if (apiKey !== undefined) {
        if (
          typeof apiKey !== "string" ||
          !apiKey.trim().startsWith("sg_live_")
        ) {
          res.status(400).json({
            error: "apiKey must be a string prefixed with sg_live_",
          });
          return;
        }
        data.apiKey = apiKey.trim();
      }

      if (maxRequests !== undefined) {
        if (!isPositiveInteger(maxRequests)) {
          res
            .status(400)
            .json({ error: "maxRequests must be a positive integer" });
          return;
        }
        data.maxRequests = maxRequests;
      }

      if (windowSeconds !== undefined) {
        if (!isPositiveInteger(windowSeconds)) {
          res
            .status(400)
            .json({ error: "windowSeconds must be a positive integer" });
          return;
        }
        data.windowSeconds = windowSeconds;
      }

      if (isActive !== undefined) {
        if (typeof isActive !== "boolean") {
          res.status(400).json({ error: "isActive must be a boolean" });
          return;
        }
        data.isActive = isActive;
      }

      if (Object.keys(data).length === 0) {
        res.status(400).json({ error: "No valid update fields provided" });
        return;
      }

      try {
        const updated = await prisma.serviceRoute.update({
          where: { id },
          data,
        });

        await invalidateRouteCache(existing.slug);
        if (updated.slug !== existing.slug) {
          await invalidateRouteCache(updated.slug);
        }

        res.json({ service: updated });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          res.status(409).json({
            error: "A service route with this slug or apiKey already exists",
          });
          return;
        }
        console.error("[admin] Failed to update service route:", err);
        res.status(500).json({ error: "Failed to update service route" });
      }
    }
  );

  router.delete(
    "/services/:id",
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const id = getParamId(req);

      try {
        const existing = await prisma.serviceRoute.findFirst({
          where: { id, userId },
        });
        if (!existing) {
          res.status(404).json({ error: "Service route not found" });
          return;
        }

        const deleted = await prisma.serviceRoute.delete({
          where: { id: existing.id },
        });

        await invalidateRouteCache(deleted.slug);
        res.json({ deleted: true, id: deleted.id, slug: deleted.slug });
      } catch (err) {
        console.error("[admin] Failed to delete service route:", err);
        res.status(500).json({ error: "Failed to delete service route" });
      }
    }
  );

  router.post(
    "/redis/reset",
    async (req: AuthenticatedRequest, res: Response) => {
      if (!isRedisConnected) {
        res.status(503).json({ error: "Redis is offline" });
        return;
      }

      const userId = req.user!.id;

      try {
        const owned = await prisma.serviceRoute.findMany({
          where: { userId },
          select: { slug: true },
        });
        const deletedKeys = await flushRateLimitKeys(owned.map((s) => s.slug));
        res.json({
          status: "reset",
          deletedKeys,
        });
      } catch (err) {
        console.error("[admin] Failed to reset Redis counters:", err);
        res.status(500).json({ error: "Failed to reset Redis counters" });
      }
    }
  );

  router.get("/bans", async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;

    try {
      const owned = await prisma.serviceRoute.findMany({
        where: { userId },
        select: { slug: true },
      });
      const bans = await listBannedClientsForSlugs(owned.map((s) => s.slug));
      res.json({ bans });
    } catch (err) {
      console.error("[admin] Failed to list banned clients:", err);
      res.status(500).json({ error: "Failed to list banned clients" });
    }
  });

  router.delete("/bans", async (req: AuthenticatedRequest, res: Response) => {
    if (!isRedisConnected) {
      res.status(503).json({ error: "Redis is offline" });
      return;
    }

    const userId = req.user!.id;
    const rawSlug =
      (req.body as { slug?: unknown })?.slug ?? req.query.slug;
    const rawClient =
      (req.body as { clientIdentifier?: unknown })?.clientIdentifier ??
      req.query.clientIdentifier;

    if (typeof rawSlug !== "string" || rawSlug.trim().length === 0) {
      res.status(400).json({ error: "slug is required" });
      return;
    }

    if (typeof rawClient !== "string" || rawClient.trim().length === 0) {
      res.status(400).json({ error: "clientIdentifier is required" });
      return;
    }

    const slug = rawSlug.trim();
    const clientIdentifier = rawClient.trim();

    try {
      const owned = await prisma.serviceRoute.findFirst({
        where: { slug, userId },
        select: { id: true },
      });

      if (!owned) {
        res.status(404).json({ error: "Service route not found" });
        return;
      }

      const unbanned = await unbanClient(slug, clientIdentifier);
      res.json({ unbanned, slug, clientIdentifier });
    } catch (err) {
      console.error("[admin] Failed to unban client:", err);
      res.status(500).json({ error: "Failed to unban client" });
    }
  });

  router.get("/stats", async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;

    try {
      const owned = await prisma.serviceRoute.findMany({
        where: { userId },
        select: { slug: true },
      });
      const slugs = owned.map((s) => s.slug);

      if (slugs.length === 0) {
        res.json({
          totalRequests: 0,
          allowedCount: 0,
          blockedCount: 0,
          avgLatencyMs: 0,
          logs: [],
        });
        return;
      }

      const baseWhere: Prisma.RequestLogWhereInput = {
        serviceSlug: { in: slugs },
      };

      const [totalRequests, allowedCount, blockedCount, latencyAgg, logs] =
        await Promise.all([
          prisma.requestLog.count({ where: baseWhere }),
          prisma.requestLog.count({
            where: { ...baseWhere, statusCode: { gte: 200, lt: 400 } },
          }),
          prisma.requestLog.count({
            where: { ...baseWhere, statusCode: 429 },
          }),
          prisma.requestLog.aggregate({
            where: baseWhere,
            _avg: { latencyMs: true },
          }),
          prisma.requestLog.findMany({
            where: baseWhere,
            orderBy: { timestamp: "desc" },
            take: 50,
          }),
        ]);

      res.json({
        totalRequests,
        allowedCount,
        blockedCount,
        avgLatencyMs: Number((latencyAgg._avg.latencyMs ?? 0).toFixed(3)),
        logs,
      });
    } catch (err) {
      console.error("[admin] Failed to query stats:", err);
      res.status(500).json({ error: "Failed to query request stats" });
    }
  });

  return router;
}
