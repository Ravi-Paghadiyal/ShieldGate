import type { RequestLogEntry } from "../types";

interface LiveLogsTableProps {
  logs: RequestLogEntry[];
}

function getStatusBadgeStyle(statusCode: number): string {
  if (statusCode >= 200 && statusCode < 300) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (statusCode === 429) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  if (statusCode === 401 || statusCode === 403) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function LiveLogsTable({ logs }: LiveLogsTableProps) {
  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-14 text-center">
        <p className="text-sm font-medium text-slate-700">
          No traffic logs recorded yet
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Use the Traffic Simulator or send requests to{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
            /proxy/:slug
          </code>{" "}
          to stream live events.
        </p>
      </div>
    );
  }

  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 text-[11px] font-medium uppercase tracking-wider text-slate-500 backdrop-blur">
          <tr>
            <th className="px-4 py-3">Timestamp</th>
            <th className="px-4 py-3">Service</th>
            <th className="px-4 py-3">Client / IP</th>
            <th className="px-4 py-3">Method &amp; Path</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Remaining</th>
            <th className="px-4 py-3">Algorithm</th>
            <th className="px-4 py-3 text-right">Latency</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {logs.map((log, index) => (
            <tr
              key={
                log.id ??
                log.clientKey ??
                `${log.timestamp}-${log.serviceSlug}-${index}`
              }
              className="transition-colors hover:bg-slate-50/80"
            >
              <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                {formatTimestamp(log.timestamp)}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900">
                {log.serviceSlug}
              </td>
              <td className="max-w-[160px] truncate px-4 py-2.5 font-mono text-[11px] text-slate-600">
                {log.clientIp}
              </td>
              <td className="max-w-[260px] truncate px-4 py-2.5 font-mono text-slate-700">
                <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                  {log.method}
                </span>
                {log.path}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${getStatusBadgeStyle(
                    log.statusCode
                  )}`}
                >
                  {log.statusCode}
                </span>
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                {log.remainingTokens}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600">
                {log.algorithm}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                {log.latencyMs.toFixed(2)} ms
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
