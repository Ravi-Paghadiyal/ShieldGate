import type {
  AdminStatsResponse,
  CreateServiceInput,
  GatewayStatusResponse,
  RateLimitAlgorithm,
  ServiceRoute,
  UpdateServiceInput,
} from "./types";

const RAW_GATEWAY_URL =
  import.meta.env.VITE_GATEWAY_URL || "http://localhost:4000";

export const GATEWAY_URL = RAW_GATEWAY_URL.replace(/\/+$/, "");

async function requestJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data;
}

export function fetchGatewayStatus(): Promise<GatewayStatusResponse> {
  return requestJson<GatewayStatusResponse>("/admin/status");
}

export function fetchAdminStats(): Promise<AdminStatsResponse> {
  return requestJson<AdminStatsResponse>("/admin/stats");
}

export async function fetchServices(): Promise<ServiceRoute[]> {
  const data = await requestJson<{ services: ServiceRoute[] }>("/admin/services");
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
