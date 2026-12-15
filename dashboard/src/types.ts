export type RateLimitAlgorithm =
  | "TOKEN_BUCKET"
  | "FIXED_WINDOW"
  | "SLIDING_WINDOW";

export const ALGORITHMS: ReadonlyArray<{
  value: RateLimitAlgorithm;
  label: string;
  shortLabel: string;
}> = [
  { value: "TOKEN_BUCKET", label: "Token Bucket", shortLabel: "Token Bucket" },
  { value: "FIXED_WINDOW", label: "Fixed Window", shortLabel: "Fixed Window" },
  {
    value: "SLIDING_WINDOW",
    label: "Sliding Window",
    shortLabel: "Sliding Window",
  },
];

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface GatewayStatusResponse {
  gateway: "online" | "offline";
  redisConnected: boolean;
  activeAlgorithm: RateLimitAlgorithm;
  uptimeSeconds: number;
}

export interface ServiceRoute {
  id: string;
  userId?: string;
  name: string;
  slug: string;
  targetBaseUrl: string;
  apiKey: string;
  maxRequests: number;
  windowSeconds: number;
  isActive: boolean;
  createdAt: string;
}

export interface CreateServiceInput {
  name: string;
  slug: string;
  targetBaseUrl: string;
  maxRequests: number;
  windowSeconds: number;
  apiKey?: string;
  isActive?: boolean;
}

export interface UpdateServiceInput {
  name?: string;
  slug?: string;
  targetBaseUrl?: string;
  apiKey?: string;
  regenerateKey?: boolean;
  maxRequests?: number;
  windowSeconds?: number;
  isActive?: boolean;
}

export interface RequestLogEntry {
  id?: number;
  clientKey?: string;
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

export interface AdminStatsResponse {
  totalRequests: number;
  allowedCount: number;
  blockedCount: number;
  avgLatencyMs: number;
  logs: RequestLogEntry[];
}

export interface TrafficChartPoint {
  epochSec: number;
  label: string;
  allowed: number;
  blocked: number;
}

export interface BannedClientRecord {
  serviceSlug: string;
  clientIdentifier: string;
  blockCount: number;
  bannedAt: string;
  ttlSeconds: number;
}

export interface AbuseAlertEvent {
  serviceSlug: string;
  clientIdentifier: string;
  blockCount: number;
  banDurationSeconds: number;
  bannedAt: string;
}
