import type {
  AdminStatsResponse,
  AuthResponse,
  AuthUser,
  BannedClientRecord,
  CreateServiceInput,
  GatewayStatusResponse,
  RateLimitAlgorithm,
  ServiceRoute,
  UpdateServiceInput,
} from "./types";

const RAW_GATEWAY_URL =
  import.meta.env.VITE_GATEWAY_URL || "http://localhost:4000";

export const GATEWAY_URL = RAW_GATEWAY_URL.replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "shieldgate_token";

export class UnauthorizedError extends Error {
  constructor(message = "Session expired. Please sign in again.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  withAuth = true
): Promise<T> {
  const token = withAuth ? getStoredToken() : null;
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (response.status === 401 && withAuth) {
    throw new UnauthorizedError(data.error || "Unauthorized");
  }

  if (!response.ok) {
    throw new Error(
      data.error || `Request failed with status ${response.status}`
    );
  }

  return data;
}

export function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    false
  );
}

export function loginUser(input: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    false
  );
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>("/auth/me");
  return data.user;
}

export function fetchGatewayStatus(): Promise<GatewayStatusResponse> {
  return requestJson<GatewayStatusResponse>("/admin/status");
}

export function fetchAdminStats(): Promise<AdminStatsResponse> {
  return requestJson<AdminStatsResponse>("/admin/stats");
}

export async function fetchServices(): Promise<ServiceRoute[]> {
  const data = await requestJson<{ services: ServiceRoute[] }>(
    "/admin/services"
  );
  return data.services;
}

export function updateAlgorithm(
  algorithm: RateLimitAlgorithm
): Promise<{ activeAlgorithm: RateLimitAlgorithm }> {
  return requestJson<{ activeAlgorithm: RateLimitAlgorithm }>(
    "/admin/algorithm",
    {
      method: "POST",
      body: JSON.stringify({ algorithm }),
    }
  );
}

export function resetRedisCounters(): Promise<{
  status: string;
  deletedKeys: number;
}> {
  return requestJson<{ status: string; deletedKeys: number }>(
    "/admin/redis/reset",
    {
      method: "POST",
    }
  );
}

export async function createService(
  input: CreateServiceInput
): Promise<ServiceRoute> {
  const data = await requestJson<{ service: ServiceRoute }>("/admin/services", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.service;
}

export async function updateService(
  id: string,
  input: UpdateServiceInput
): Promise<ServiceRoute> {
  const data = await requestJson<{ service: ServiceRoute }>(
    `/admin/services/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    }
  );
  return data.service;
}

export function deleteService(
  id: string
): Promise<{ deleted: boolean; id: string; slug: string }> {
  return requestJson<{ deleted: boolean; id: string; slug: string }>(
    `/admin/services/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    }
  );
}

export async function fetchBannedClients(): Promise<BannedClientRecord[]> {
  const data = await requestJson<{ bans: BannedClientRecord[] }>("/admin/bans");
  return data.bans;
}

export function unbanClient(
  slug: string,
  clientIdentifier: string
): Promise<{ unbanned: boolean; slug: string; clientIdentifier: string }> {
  return requestJson<{
    unbanned: boolean;
    slug: string;
    clientIdentifier: string;
  }>("/admin/bans", {
    method: "DELETE",
    body: JSON.stringify({ slug, clientIdentifier }),
  });
}

export function buildProxyUrl(slug: string, path: string): string {
  const trimmed = path.trim();
  const normalizedPath =
    trimmed.length === 0
      ? "/"
      : trimmed.startsWith("/")
        ? trimmed
        : `/${trimmed}`;
  return `${GATEWAY_URL}/proxy/${encodeURIComponent(slug)}${normalizedPath}`;
}
