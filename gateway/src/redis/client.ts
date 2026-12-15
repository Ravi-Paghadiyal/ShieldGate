import Redis, { RedisOptions } from "ioredis";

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

export async function flushRateLimitKeys(): Promise<number> {
  if (!isRedisConnected) {
    throw new Error("Redis is not connected");
  }

  let deletedCount = 0;
  let cursor = "0";

  do {
    const [nextCursor, keys] = await redis.scan(
      cursor,
      "MATCH",
      "rl:*",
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
