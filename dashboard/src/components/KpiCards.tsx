import { Activity, CheckCircle2, Gauge, ShieldAlert } from "lucide-react";

interface KpiCardsProps {
  totalRequests: number;
  allowedCount: number;
  blockedCount: number;
  avgLatencyMs: number;
  isLoading: boolean;
}

export function KpiCards({
  totalRequests,
  allowedCount,
  blockedCount,
  avgLatencyMs,
  isLoading,
}: KpiCardsProps) {
  const allowRate =
    totalRequests > 0 ? ((allowedCount / totalRequests) * 100).toFixed(1) : "0.0";
  const blockRate =
    totalRequests > 0 ? ((blockedCount / totalRequests) * 100).toFixed(1) : "0.0";

  const cards = [
    {
      label: "Total Requests",
      value: totalRequests.toLocaleString(),
      sublabel: "All proxied & evaluated calls",
      icon: Activity,
      accentClass: "text-slate-700 bg-slate-100 border-slate-200",
      valueClass: "text-slate-900",
    },
    {
      label: "Allowed (200 OK)",
      value: allowedCount.toLocaleString(),
      sublabel: `${allowRate}% pass-through rate`,
      icon: CheckCircle2,
      accentClass: "text-emerald-700 bg-emerald-50 border-emerald-200/70",
      valueClass: "text-emerald-700",
    },
    {
      label: "Blocked (429 Rejected)",
      value: blockedCount.toLocaleString(),
      sublabel: `${blockRate}% throttled by policy`,
      icon: ShieldAlert,
      accentClass: "text-rose-700 bg-rose-50 border-rose-200/70",
      valueClass: "text-rose-700",
    },
    {
      label: "Avg Gateway Latency",
      value: `${avgLatencyMs.toFixed(2)} ms`,
      sublabel: "End-to-end proxy + Redis Lua",
      icon: Gauge,
      accentClass: "text-slate-700 bg-slate-100 border-slate-200",
      valueClass: "text-slate-900",
    },
  ];

  return (
    <section
      aria-label="Key performance indicators"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition-colors hover:border-slate-300"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                {card.label}
              </span>
              <span
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${card.accentClass}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              {isLoading ? (
                <div className="h-8 w-24 animate-pulse rounded bg-slate-100" />
              ) : (
                <p
                  className={`tabular-nums text-2xl font-semibold tracking-tight ${card.valueClass}`}
                >
                  {card.value}
                </p>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{card.sublabel}</p>
          </div>
        );
      })}
    </section>
  );
}
