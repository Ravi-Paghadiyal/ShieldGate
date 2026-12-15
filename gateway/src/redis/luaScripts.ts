import crypto from "crypto";
import { RateLimitAlgorithm, RateLimitResult } from "../types";
import { redis } from "./client";

export const TOKEN_BUCKET = `
local key = KEYS[1]
local maxRequests = tonumber(ARGV[1])
local windowSeconds = tonumber(ARGV[2])
local nowMs = tonumber(ARGV[3])

local windowMs = windowSeconds * 1000
local refillRatePerMs = maxRequests / windowMs

local state = redis.call('HMGET', key, 'tokens', 'lastRefillMs')
local tokens = tonumber(state[1])
local lastRefillMs = tonumber(state[2])

if tokens == nil or lastRefillMs == nil then
  tokens = maxRequests
  lastRefillMs = nowMs
else
  local elapsedMs = math.max(0, nowMs - lastRefillMs)
  tokens = math.min(maxRequests, tokens + (elapsedMs * refillRatePerMs))
  lastRefillMs = nowMs
end

local allowed = 0
local remaining = 0
local retryAfter = 0

if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
  remaining = math.floor(tokens)
else
  allowed = 0
  remaining = 0
  local deficit = 1 - tokens
  retryAfter = math.max(1, math.ceil((deficit / refillRatePerMs) / 1000))
end

redis.call('HSET', key, 'tokens', string.format('%.6f', tokens), 'lastRefillMs', string.format('%.0f', lastRefillMs))
redis.call('PEXPIRE', key, math.ceil(windowMs * 2))

return { allowed, remaining, retryAfter }
`;

export const FIXED_WINDOW = `
local key = KEYS[1]
local maxRequests = tonumber(ARGV[1])
local windowSeconds = tonumber(ARGV[2])

local current = redis.call('INCR', key)
if current == 1 then
  redis.call('EXPIRE', key, windowSeconds)
end

if current <= maxRequests then
  return { 1, maxRequests - current, 0 }
end

local ttl = redis.call('TTL', key)
if ttl < 0 then
  redis.call('EXPIRE', key, windowSeconds)
  ttl = windowSeconds
end

return { 0, 0, math.max(1, ttl) }
`;

export const SLIDING_WINDOW = `
local key = KEYS[1]
local maxRequests = tonumber(ARGV[1])
local windowSeconds = tonumber(ARGV[2])
local nowMs = tonumber(ARGV[3])
local member = ARGV[4]

local windowMs = windowSeconds * 1000
local windowStart = nowMs - windowMs

redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart)
local count = redis.call('ZCARD', key)

if count < maxRequests then
  redis.call('ZADD', key, nowMs, member)
  redis.call('PEXPIRE', key, windowMs)
  local remaining = maxRequests - (count + 1)
  return { 1, remaining, 0 }
end

local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local retryAfter = 1
if oldest[2] ~= nil then
  local oldestScore = tonumber(oldest[2])
  local waitMs = (oldestScore + windowMs) - nowMs
  retryAfter = math.max(1, math.ceil(waitMs / 1000))
end

return { 0, 0, retryAfter }
`;

function parseScriptTuple(rawResult: unknown): RateLimitResult {
  if (!Array.isArray(rawResult) || rawResult.length < 3) {
    throw new Error("Unexpected response from rate-limit Lua script");
  }

  return {
    allowed: Number(rawResult[0]) === 1,
    remaining: Math.max(0, Number(rawResult[1])),
    retryAfterSeconds: Math.max(0, Number(rawResult[2])),
  };
}

export async function evaluateRateLimit(
  algorithm: RateLimitAlgorithm,
  slug: string,
  clientIdentifier: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const nowMs = Date.now();
  const baseKey = `rl:${slug}:${clientIdentifier}`;

  switch (algorithm) {
    case "TOKEN_BUCKET": {
      const key = `${baseKey}:tb`;
      const res = await redis.eval(
        TOKEN_BUCKET,
        1,
        key,
        String(maxRequests),
        String(windowSeconds),
        String(nowMs)
      );
      return parseScriptTuple(res);
    }

    case "FIXED_WINDOW": {
      const bucket = Math.floor(nowMs / (windowSeconds * 1000));
      const key = `${baseKey}:fw:${bucket}`;
      const res = await redis.eval(
        FIXED_WINDOW,
        1,
        key,
        String(maxRequests),
        String(windowSeconds)
      );
      return parseScriptTuple(res);
    }

    case "SLIDING_WINDOW": {
      const key = `${baseKey}:sw`;
      const member = `${nowMs}:${crypto.randomUUID()}`;
      const res = await redis.eval(
        SLIDING_WINDOW,
        1,
        key,
        String(maxRequests),
        String(windowSeconds),
        String(nowMs),
        member
      );
      return parseScriptTuple(res);
    }
  }
}
