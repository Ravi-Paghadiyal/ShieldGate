import { LogOut, RotateCcw, Shield } from "lucide-react";
import { ALGORITHMS, type AuthUser, type RateLimitAlgorithm } from "../types";

interface HeaderBarProps {
  user: AuthUser;
  gatewayOnline: boolean;
  redisConnected: boolean;
  activeAlgorithm: RateLimitAlgorithm;
  isUpdatingAlgorithm: boolean;
  isResettingRedis: boolean;
  onSelectAlgorithm: (algorithm: RateLimitAlgorithm) => void;
  onResetRedis: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  user,
  gatewayOnline,
  redisConnected,
  activeAlgorithm,
  isUpdatingAlgorithm,
  isResettingRedis,
  onSelectAlgorithm,
  onResetRedis,
  onLogout,
}: HeaderBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-6 py-3.5">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-900 text-white shadow-xs">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                ShieldGate
              </h1>
              <p className="text-xs text-slate-500">
                API Rate Limiter &amp; Dynamic Proxy
              </p>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium"
            aria-label="System connection status"
          >
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span
                className={`h-2 w-2 rounded-full ${
                  gatewayOnline ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              Gateway {gatewayOnline ? "Online" : "Offline"}
            </span>
            <span className="text-slate-300">/</span>
            <span
              className={`inline-flex items-center gap-1.5 ${
                !gatewayOnline
                  ? "text-slate-400"
                  : redisConnected
                    ? "text-emerald-700"
                    : "text-amber-700"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  !gatewayOnline
                    ? "bg-slate-300"
                    : redisConnected
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                }`}
              />
              Redis{" "}
              {!gatewayOnline
                ? "Unknown"
                : redisConnected
                  ? "Connected"
                  : "Fail-Open"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            role="group"
            aria-label="Rate-limiting algorithm selector"
          >
            {ALGORITHMS.map((algo) => {
              const selected = activeAlgorithm === algo.value;
              return (
                <button
                  key={algo.value}
                  type="button"
                  disabled={!gatewayOnline || isUpdatingAlgorithm}
                  onClick={() => onSelectAlgorithm(algo.value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:text-slate-900"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {algo.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!gatewayOnline || isResettingRedis}
            onClick={onResetRedis}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${isResettingRedis ? "animate-spin" : ""}`}
            />
            {isResettingRedis ? "Resetting..." : "Reset Counters"}
          </button>

          <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-medium text-slate-800">{user.name}</p>
              <p className="text-[11px] text-slate-400">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
