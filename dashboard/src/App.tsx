import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  GATEWAY_URL,
  createService,
  deleteService,
  fetchAdminStats,
  fetchGatewayStatus,
  fetchServices,
  resetRedisCounters,
  updateAlgorithm,
  updateService,
} from "./api";
import { HeaderBar } from "./components/HeaderBar";
import { KpiCards } from "./components/KpiCards";
import { LiveLogsTable } from "./components/LiveLogsTable";
import { ServicesManager } from "./components/ServicesManager";
import { TrafficChart } from "./components/TrafficChart";
import { TrafficSimulator } from "./components/TrafficSimulator";
import type {
  CreateServiceInput,
  RateLimitAlgorithm,
  RequestLogEntry,
  ServiceRoute,
  TrafficChartPoint,
} from "./types";

const MAX_LOG_ROWS = 100;
const CHART_WINDOW_SECONDS = 30;

interface KpiState {
  totalRequests: number;
  allowedCount: number;
  blockedCount: number;
  avgLatencyMs: number;
}

interface BucketCounts {
  allowed: number;
  blocked: number;
}

function formatEpochSecondLabel(epochSec: number): string {
  return new Date(epochSec * 1000).toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function buildChartSeries(
  nowSec: number,
  buckets: Map<number, BucketCounts>
): TrafficChartPoint[] {
  const startSec = nowSec - (CHART_WINDOW_SECONDS - 1);
  const points: TrafficChartPoint[] = [];

  for (let sec = startSec; sec <= nowSec; sec += 1) {
    const counts = buckets.get(sec);
    points.push({
      epochSec: sec,
      label: formatEpochSecondLabel(sec),
      allowed: counts?.allowed ?? 0,
      blocked: counts?.blocked ?? 0,
    });
  }

  return points;
}

function pruneOldBuckets(
  buckets: Map<number, BucketCounts>,
  nowSec: number
): void {
  const cutoff = nowSec - (CHART_WINDOW_SECONDS + 5);
  for (const key of buckets.keys()) {
    if (key < cutoff) {
      buckets.delete(key);
    }
  }
}

export function App() {
  const [gatewayOnline, setGatewayOnline] = useState<boolean>(false);
  const [redisConnected, setRedisConnected] = useState<boolean>(false);
  const [activeAlgorithm, setActiveAlgorithm] =
    useState<RateLimitAlgorithm>("TOKEN_BUCKET");
  const [isUpdatingAlgorithm, setIsUpdatingAlgorithm] = useState<boolean>(false);
  const [isResettingRedis, setIsResettingRedis] = useState<boolean>(false);

  const [kpi, setKpi] = useState<KpiState>({
    totalRequests: 0,
    allowedCount: 0,
    blockedCount: 0,
    avgLatencyMs: 0,
  });
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [logs, setLogs] = useState<RequestLogEntry[]>([]);
  const [services, setServices] = useState<ServiceRoute[]>([]);
  const [activeTab, setActiveTab] = useState<"logs" | "services">("logs");
  const [banner, setBanner] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);

  const bucketsRef = useRef<Map<number, BucketCounts>>(new Map());
  const eventSeqRef = useRef<number>(0);
  const [chartNowSec, setChartNowSec] = useState<number>(() =>
    Math.floor(Date.now() / 1000)
  );
  const [chartTick, setChartTick] = useState<number>(0);

  const showBanner = useCallback(
    (tone: "info" | "error", text: string) => {
      setBanner({ tone, text });
    },
    []
  );

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), 4000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const refreshStatus = useCallback(async () => {
    try {
      const status = await fetchGatewayStatus();
      setGatewayOnline(status.gateway === "online");
      setRedisConnected(status.redisConnected);
      setActiveAlgorithm(status.activeAlgorithm);
    } catch {
      setGatewayOnline(false);
      setRedisConnected(false);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setIsLoadingInitial(true);
    try {
      const [status, stats, routeList] = await Promise.all([
        fetchGatewayStatus(),
        fetchAdminStats(),
        fetchServices(),
      ]);

      setGatewayOnline(status.gateway === "online");
      setRedisConnected(status.redisConnected);
      setActiveAlgorithm(status.activeAlgorithm);

      setKpi({
        totalRequests: stats.totalRequests,
        allowedCount: stats.allowedCount,
        blockedCount: stats.blockedCount,
        avgLatencyMs: stats.avgLatencyMs,
      });

      setLogs(stats.logs.slice(0, MAX_LOG_ROWS));
      setServices(routeList);

      const nowSec = Math.floor(Date.now() / 1000);
      const seededBuckets = new Map<number, BucketCounts>();
      for (const entry of stats.logs) {
        const tsMs = Date.parse(entry.timestamp);
        if (Number.isNaN(tsMs)) continue;
        const sec = Math.floor(tsMs / 1000);
        if (sec < nowSec - CHART_WINDOW_SECONDS) continue;

        const existing = seededBuckets.get(sec) ?? { allowed: 0, blocked: 0 };
        if (entry.statusCode >= 200 && entry.statusCode < 400) {
          existing.allowed += 1;
        } else if (entry.statusCode === 429) {
          existing.blocked += 1;
        }
        seededBuckets.set(sec, existing);
      }
      bucketsRef.current = seededBuckets;
      setChartNowSec(nowSec);
      setChartTick((t) => t + 1);
    } catch (err) {
      setGatewayOnline(false);
      setRedisConnected(false);
      showBanner(
        "error",
        err instanceof Error
          ? `Cannot reach gateway at ${GATEWAY_URL}: ${err.message}`
          : `Cannot reach gateway at ${GATEWAY_URL}`
      );
    } finally {
      setIsLoadingInitial(false);
    }
  }, [showBanner]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      pruneOldBuckets(bucketsRef.current, nowSec);
      setChartNowSec(nowSec);
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const statusInterval = window.setInterval(() => {
      void refreshStatus();
    }, 5000);
    return () => window.clearInterval(statusInterval);
  }, [refreshStatus]);

  useEffect(() => {
    const socket = io(GATEWAY_URL, {
      transports: ["websocket", "polling"],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socket.on("connect", () => {
      setGatewayOnline(true);
      void refreshStatus();
    });

    socket.on("disconnect", () => {
      setGatewayOnline(false);
    });

    socket.on(
      "algorithm_changed",
      (payload: { activeAlgorithm?: RateLimitAlgorithm; algorithm?: RateLimitAlgorithm }) => {
        const next = payload.activeAlgorithm ?? payload.algorithm;
        if (next) {
          setActiveAlgorithm(next);
        }
      }
    );

    socket.on("traffic_event", (event: RequestLogEntry) => {
      eventSeqRef.current += 1;
      const clientKey = `rt-${eventSeqRef.current}`;

      setKpi((prev) => {
        const nextTotal = prev.totalRequests + 1;
        const isAllowed = event.statusCode >= 200 && event.statusCode < 400;
        const isBlocked = event.statusCode === 429;
        const nextAvg =
          (prev.avgLatencyMs * prev.totalRequests + event.latencyMs) /
          nextTotal;

        return {
          totalRequests: nextTotal,
          allowedCount: prev.allowedCount + (isAllowed ? 1 : 0),
          blockedCount: prev.blockedCount + (isBlocked ? 1 : 0),
          avgLatencyMs: Number(nextAvg.toFixed(3)),
        };
      });

      setLogs((prev) => [{ ...event, clientKey }, ...prev].slice(0, MAX_LOG_ROWS));

      const parsedMs = Date.parse(event.timestamp);
      const sec = Number.isNaN(parsedMs)
        ? Math.floor(Date.now() / 1000)
        : Math.floor(parsedMs / 1000);

      const currentBucket = bucketsRef.current.get(sec) ?? {
        allowed: 0,
        blocked: 0,
      };
      if (event.statusCode >= 200 && event.statusCode < 400) {
        currentBucket.allowed += 1;
      } else if (event.statusCode === 429) {
        currentBucket.blocked += 1;
      }
      bucketsRef.current.set(sec, currentBucket);

      const nowSec = Math.max(sec, Math.floor(Date.now() / 1000));
      pruneOldBuckets(bucketsRef.current, nowSec);
      setChartNowSec(nowSec);
      setChartTick((t) => t + 1);
    });

    return () => {
      socket.disconnect();
    };
  }, [refreshStatus]);

  const chartData = useMemo(
    () => buildChartSeries(chartNowSec, bucketsRef.current),
    // chartTick triggers re-computation when bucketsRef mutates inside the current second
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chartNowSec, chartTick]
  );

  async function handleSelectAlgorithm(algorithm: RateLimitAlgorithm): Promise<void> {
    if (algorithm === activeAlgorithm) return;
    setIsUpdatingAlgorithm(true);
    try {
      const result = await updateAlgorithm(algorithm);
      setActiveAlgorithm(result.activeAlgorithm);
      showBanner("info", `Rate-limit algorithm switched to ${result.activeAlgorithm}.`);
    } catch (err) {
      showBanner(
        "error",
        err instanceof Error ? err.message : "Failed to switch algorithm"
      );
    } finally {
      setIsUpdatingAlgorithm(false);
    }
  }

  async function handleResetRedis(): Promise<void> {
    setIsResettingRedis(true);
    try {
      const result = await resetRedisCounters();
      showBanner(
        "info",
        `Cleared ${result.deletedKeys} live Redis rate-limit key(s).`
      );
    } catch (err) {
      showBanner(
        "error",
        err instanceof Error ? err.message : "Failed to reset Redis counters"
      );
    } finally {
      setIsResettingRedis(false);
    }
  }

  async function handleCreateService(input: CreateServiceInput): Promise<void> {
    const created = await createService(input);
    setServices((prev) => [created, ...prev]);
    showBanner("info", `Registered service route "${created.slug}".`);
  }

  async function handleToggleActive(service: ServiceRoute): Promise<void> {
    try {
      const updated = await updateService(service.id, {
        isActive: !service.isActive,
      });
      setServices((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err) {
      showBanner(
        "error",
        err instanceof Error ? err.message : "Failed to update service status"
      );
    }
  }

  async function handleDeleteService(service: ServiceRoute): Promise<void> {
    try {
      await deleteService(service.id);
      setServices((prev) => prev.filter((item) => item.id !== service.id));
      showBanner("info", `Deleted service route "${service.slug}".`);
    } catch (err) {
      showBanner(
        "error",
        err instanceof Error ? err.message : "Failed to delete service"
      );
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <HeaderBar
        gatewayOnline={gatewayOnline}
        redisConnected={redisConnected}
        activeAlgorithm={activeAlgorithm}
        isUpdatingAlgorithm={isUpdatingAlgorithm}
        isResettingRedis={isResettingRedis}
        onSelectAlgorithm={(algo) => void handleSelectAlgorithm(algo)}
        onResetRedis={() => void handleResetRedis()}
      />

      <main className="mx-auto max-w-[1400px] space-y-6 px-6 py-6">
        {banner && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
              banner.tone === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-slate-200 bg-white text-slate-700 shadow-2xs"
            }`}
          >
            {banner.text}
          </div>
        )}

        <KpiCards
          totalRequests={kpi.totalRequests}
          allowedCount={kpi.allowedCount}
          blockedCount={kpi.blockedCount}
          avgLatencyMs={kpi.avgLatencyMs}
          isLoading={isLoadingInitial}
        />

        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <TrafficChart data={chartData} />
          </div>
          <div className="lg:col-span-4">
            <TrafficSimulator
              services={services}
              gatewayOnline={gatewayOnline}
            />
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 pt-3">
            <div className="flex items-center gap-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "logs"}
                onClick={() => setActiveTab("logs")}
                className={`border-b-2 pb-3 text-xs font-semibold transition-colors ${
                  activeTab === "logs"
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Live Request Logs
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                  {logs.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "services"}
                onClick={() => setActiveTab("services")}
                className={`border-b-2 pb-3 text-xs font-semibold transition-colors ${
                  activeTab === "services"
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Protected Services &amp; Rules
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                  {services.length}
                </span>
              </button>
            </div>

            <span className="pb-3 font-mono text-[11px] text-slate-400">
              {GATEWAY_URL}
            </span>
          </div>

          {activeTab === "logs" ? (
            <LiveLogsTable logs={logs} />
          ) : (
            <ServicesManager
              services={services}
              gatewayOnline={gatewayOnline}
              onCreateService={handleCreateService}
              onToggleActive={handleToggleActive}
              onDeleteService={handleDeleteService}
            />
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
