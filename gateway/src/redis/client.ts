import Redis, { RedisOptions } from "ioredis";
import { BannedClientRecord } from "../types";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

export let isRedisConnected = false;

const redisOptions: RedisOptions = {
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  connectTimeout: 3000,
  retryStrategy: (times: number) => Math.min(times * 500, 5000),
  ...(REDIS_URL.startsWith("rediss://") ? { tls: {} } : {}),
};

export const redis = new Redis(REDIS_URL, redisOptions);

redis.on("connect", () => {
  isRedisConnected = true;
  console.log("[redis] Connected to Redis");
});

redis.on("ready", () => {
  isRedisConnected = true;
});

redis.on("error", (err: Error) => {
  if (isRedisConnected) {
    console.warn(`[redis] Connection error: ${err.message}`);
  }
  isRedisConnected = false;
});

redis.on("close", () => {
  if (isRedisConnected) {
    console.warn("[redis] Connection closed; gateway entering FAIL-OPEN mode");
  }
  isRedisConnected = false;
});

redis.on("end", () => {
  isRedisConnected = false;
});

export function getRedisRouteCacheKey(slug: string): string {
  return `route:${slug}`;
}

export function getRedisBanKey(slug: string, clientIdentifier: string): string {
  return `ban:${slug}:${clientIdentifier}`;
}

export function getRedisAbuseKey(
  slug: string,
  clientIdentifier: string
): string {
  return `abuse:${slug}:${clientIdentifier}`;
}

export async function invalidateRouteCache(slug: string): Promise<void> {
  if (!isRedisConnected) {
    return;
  }

  try {
    await redis.del(getRedisRouteCacheKey(slug));
  } catch (err) {
    console.warn(
      `[redis] Failed to invalidate cache for route "${slug}":`,
      err instanceof Error ? err.message : err
    );
  }
}

async function scanAndDeletePattern(pattern: string): Promise<number> {
  let deletedCount = 0;
  let cursor = "0";

  do {
    const [nextCursor, keys] = await redis.scan(
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      200
    );
    cursor = nextCursor;

    if (keys.length > 0) {
      deletedCount += await redis.del(...keys);
    }
  } while (cursor !== "0");

  return deletedCount;
}

export async function flushRateLimitKeys(slugs?: string[]): Promise<number> {
  if (!isRedisConnected) {
    throw new Error("Redis is not connected");
  }

  if (!slugs) {
    return scanAndDeletePattern("rl:*");
  }

  if (slugs.length === 0) {
    return 0;
  }

  let deletedCount = 0;
  for (const slug of slugs) {
    deletedCount += await scanAndDeletePattern(`rl:${slug}:*`);
  }
  return deletedCount;
}

export async function listBannedClientsForSlugs(
  slugs: string[]
): Promise<BannedClientRecord[]> {
  if (!isRedisConnected || slugs.length === 0) {
    return [];
  }

  const allKeys: string[] = [];
  for (const slug of slugs) {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        "MATCH",
        `ban:${slug}:*`,
        "COUNT",
        200
      );
      cursor = nextCursor;
      allKeys.push(...keys);
    } while (cursor !== "0");
  }

  if (allKeys.length === 0) {
    return [];
  }

  const records: BannedClientRecord[] = [];
  for (const key of allKeys) {
    const [rawValue, ttl] = await Promise.all([
      redis.get(key),
      redis.ttl(key),
    ]);
    if (!rawValue || ttl <= 0) {
      continue;
    }

    try {
      const parsed = JSON.parse(rawValue) as {
        serviceSlug?: string;
        clientIdentifier?: string;
        blockCount?: number;
        bannedAt?: string;
      };
      const firstColon = key.indexOf(":");
      const secondColon = key.indexOf(":", firstColon + 1);
      const fallbackSlug =
        firstColon !== -1 && secondColon !== -1
          ? key.slice(firstColon + 1, secondColon)
          : "unknown";
      const fallbackClient =
        secondColon !== -1 ? key.slice(secondColon + 1) : "unknown";

      records.push({
        serviceSlug: parsed.serviceSlug ?? fallbackSlug,
        clientIdentifier: parsed.clientIdentifier ?? fallbackClient,
        blockCount: parsed.blockCount ?? 15,
        bannedAt: parsed.bannedAt ?? new Date().toISOString(),
        ttlSeconds: ttl,
      });
    } catch {
      // Ignore malformed ban key
    }
  }

  return records.sort(
    (a, b) => Date.parse(b.bannedAt) - Date.parse(a.bannedAt)
  );
}

export async function unbanClient(
  slug: string,
  clientIdentifier: string
): Promise<boolean> {
  if (!isRedisConnected) {
    throw new Error("Redis is not connected");
  }

  const deleted = await redis.del(
    getRedisBanKey(slug, clientIdentifier),
    getRedisAbuseKey(slug, clientIdentifier)
  );
  return deleted > 0;
}
