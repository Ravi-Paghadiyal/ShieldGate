export type RateLimitAlgorithm =
  | "TOKEN_BUCKET"
  | "FIXED_WINDOW"
  | "SLIDING_WINDOW";

export const VALID_ALGORITHMS: readonly RateLimitAlgorithm[] = [
  "TOKEN_BUCKET",
  "FIXED_WINDOW",
  "SLIDING_WINDOW",
] as const;

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export interface CachedServiceRoute {
  id: string;
  userId: string;
  name: string;
  slug: string;
  targetBaseUrl: string;
  apiKey: string;
  maxRequests: number;
  windowSeconds: number;
  isActive: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface TrafficEventPayload {
  serviceSlug: string;
  apiKey: string;
  path: string;
  method: string;
  statusCode: number;
  remainingTokens: number;
  latencyMs: number;
  algorithm: string;
  clientIp: string;
  timestamp: string;
}

export interface AbuseAlertPayload {
  serviceSlug: string;
  clientIdentifier: string;
  blockCount: number;
  banDurationSeconds: number;
  bannedAt: string;
}

export interface BannedClientRecord {
  serviceSlug: string;
  clientIdentifier: string;
  blockCount: number;
  bannedAt: string;
  ttlSeconds: number;
}
