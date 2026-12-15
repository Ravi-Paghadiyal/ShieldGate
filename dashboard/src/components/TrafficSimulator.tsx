import { useEffect, useState } from "react";
import { Play, User, Users, Zap } from "lucide-react";
import { buildProxyUrl } from "../api";
import type { ServiceRoute } from "../types";

interface TrafficSimulatorProps {
  services: ServiceRoute[];
  gatewayOnline: boolean;
}

type ClientMode = "single" | "distinct";

interface BurstResult {
  completed: number;
  total: number;
  ok200: number;
  blocked429: number;
  banned403: number;
  other: number;
  durationMs: number | null;
}

export function TrafficSimulator({
  services,
  gatewayOnline,
}: TrafficSimulatorProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [endpointPath, setEndpointPath] = useState<string>("/products");
  const [clientMode, setClientMode] = useState<ClientMode>("single");
  const [singleClientId, setSingleClientId] =
    useState<string>("sim-attacker-01");
  const [totalRequests, setTotalRequests] = useState<number>(25);
  const [concurrency, setConcurrency] = useState<number>(10);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [burstResult, setBurstResult] = useState<BurstResult | null>(null);

  useEffect(() => {
    if (services.length === 0) {
      setSelectedSlug("");
      return;
    }

    const exists = services.some((svc) => svc.slug === selectedSlug);
    if (!exists) {
      const demo = services.find((svc) => svc.slug === "demo-store");
      setSelectedSlug(demo ? demo.slug : services[0].slug);
    }
  }, [services, selectedSlug]);

  const selectedService = services.find((svc) => svc.slug === selectedSlug);

  async function handleFireBurst(): Promise<void> {
    if (!selectedService || isRunning) {
      return;
    }

    const total = totalRequests;
    const workerCount = Math.min(concurrency, total);
    const targetUrl = buildProxyUrl(selectedService.slug, endpointPath);
    const baseClientId = singleClientId.trim() || "sim-attacker-01";

    setIsRunning(true);
    setBurstResult({
      completed: 0,
      total,
      ok200: 0,
      blocked429: 0,
      banned403: 0,
      other: 0,
      durationMs: null,
    });

    const startedAt = performance.now();
    let nextIndex = 0;

    const runWorker = async (): Promise<void> => {
      while (true) {
        const current = nextIndex;
        nextIndex += 1;
        if (current >= total) {
          return;
        }

        const clientId =
          clientMode === "single"
            ? baseClientId
            : `sim-user-${current + 1}`;

        let status = 0;
        let isBan = false;
        try {
          const res = await fetch(targetUrl, {
            method: "GET",
            headers: {
              "x-api-key": selectedService.apiKey,
              "x-client-id": clientId,
            },
          });
          status = res.status;
          isBan =
            status === 403 && res.headers.get("X-RateLimit-Ban") === "true";
        } catch {
          status = 0;
        }

        setBurstResult((prev) => {
          if (!prev) return prev;
          const isAllowed = status >= 200 && status < 400;
          const isBlocked = status === 429;
          const isBanned = isBan || status === 403;
          return {
            ...prev,
            completed: prev.completed + 1,
            ok200: prev.ok200 + (isAllowed ? 1 : 0),
            blocked429: prev.blocked429 + (isBlocked ? 1 : 0),
            banned403: prev.banned403 + (isBanned ? 1 : 0),
            other:
              prev.other + (!isAllowed && !isBlocked && !isBanned ? 1 : 0),
          };
        });
      }
    };

    const workers = Array.from({ length: workerCount }, () => runWorker());
    await Promise.all(workers);

    const elapsed = Math.round(performance.now() - startedAt);
    setBurstResult((prev) => (prev ? { ...prev, durationMs: elapsed } : prev));
    setIsRunning(false);
  }

  const progressPct =
    burstResult && burstResult.total > 0
      ? Math.round((burstResult.completed / burstResult.total) * 100)
      : 0;

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Traffic Simulator
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Simulate single abusive clients or distinct end-users
            </p>
          </div>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            <Zap className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="sim-service"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Target Service
            </label>
            <select
              id="sim-service"
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              disabled={services.length === 0 || isRunning}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
            >
              {services.length === 0 ? (
                <option value="">No registered services</option>
              ) : (
                services.map((svc) => (
                  <option key={svc.id} value={svc.slug}>
                    {svc.name} ({svc.slug}) — {svc.maxRequests} req /{" "}
                    {svc.windowSeconds}s{svc.isActive ? "" : " [Disabled]"}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-700">
              Client Simulation Mode
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setClientMode("single")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
                  clientMode === "single"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <User className="h-3 w-3" />
                Single Abusive Client
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setClientMode("distinct")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
                  clientMode === "distinct"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="h-3 w-3" />
                Distinct Users
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="sim-path"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Endpoint Path
              </label>
              <input
                id="sim-path"
                type="text"
                value={endpointPath}
                onChange={(e) => setEndpointPath(e.target.value)}
                disabled={isRunning}
                placeholder="/products"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="sim-client-id"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {clientMode === "single" ? "x-client-id" : "Client Prefix"}
              </label>
              <input
                id="sim-client-id"
                type="text"
                value={
                  clientMode === "single"
                    ? singleClientId
                    : "sim-user-1..N"
                }
                onChange={(e) => setSingleClientId(e.target.value)}
                disabled={isRunning || clientMode === "distinct"}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="sim-total" className="font-medium text-slate-700">
                Total Requests
              </label>
              <span className="tabular-nums font-semibold text-slate-900">
                {totalRequests}
              </span>
            </div>
            <input
              id="sim-total"
              type="range"
              min={5}
              max={100}
              step={1}
              value={totalRequests}
              onChange={(e) => setTotalRequests(Number(e.target.value))}
              disabled={isRunning}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-slate-900"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label
                htmlFor="sim-concurrency"
                className="font-medium text-slate-700"
              >
                Concurrency
              </label>
              <span className="tabular-nums font-semibold text-slate-900">
                {concurrency} workers
              </span>
            </div>
            <input
              id="sim-concurrency"
              type="range"
              min={1}
              max={20}
              step={1}
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              disabled={isRunning}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-slate-900"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <button
          type="button"
          onClick={() => void handleFireBurst()}
          disabled={!gatewayOnline || !selectedService || isRunning}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {isRunning
            ? `Sending ${burstResult?.completed ?? 0}/${totalRequests}...`
            : "Fire Burst Traffic"}
        </button>

        {burstResult && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-600">
              <span>
                Progress: {burstResult.completed}/{burstResult.total}
              </span>
              <span className="tabular-nums">
                {burstResult.durationMs !== null
                  ? `${burstResult.durationMs} ms`
                  : `${progressPct}%`}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-slate-900 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center text-xs">
              <div className="rounded-md border border-emerald-200/80 bg-emerald-50 py-1">
                <div className="tabular-nums font-semibold text-emerald-700">
                  {burstResult.ok200}
                </div>
                <div className="text-[10px] text-emerald-700/80">200</div>
              </div>
              <div className="rounded-md border border-rose-200/80 bg-rose-50 py-1">
                <div className="tabular-nums font-semibold text-rose-700">
                  {burstResult.blocked429}
                </div>
                <div className="text-[10px] text-rose-700/80">429</div>
              </div>
              <div className="rounded-md border border-amber-200/80 bg-amber-50 py-1">
                <div className="tabular-nums font-semibold text-amber-700">
                  {burstResult.banned403}
                </div>
                <div className="text-[10px] text-amber-700/80">403 Ban</div>
              </div>
              <div className="rounded-md border border-slate-200 bg-white py-1">
                <div className="tabular-nums font-semibold text-slate-700">
                  {burstResult.other}
                </div>
                <div className="text-[10px] text-slate-500">Other</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
