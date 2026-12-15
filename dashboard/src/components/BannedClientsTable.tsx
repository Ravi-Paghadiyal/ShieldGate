import { useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import type { BannedClientRecord } from "../types";

interface BannedClientsTableProps {
  bans: BannedClientRecord[];
  gatewayOnline: boolean;
  onUnban: (serviceSlug: string, clientIdentifier: string) => Promise<void>;
}

function formatTtl(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function BannedClientsTable({
  bans,
  gatewayOnline,
  onUnban,
}: BannedClientsTableProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function handleUnban(ban: BannedClientRecord): Promise<void> {
    const key = `${ban.serviceSlug}:${ban.clientIdentifier}`;
    setBusyKey(key);
    try {
      await onUnban(ban.serviceSlug, ban.clientIdentifier);
    } finally {
      setBusyKey(null);
    }
  }

  if (bans.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-14 text-center">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
          <ShieldCheck className="h-4 w-4" />
        </span>
        <p className="mt-3 text-sm font-medium text-slate-700">
          No banned clients right now
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-500">
          Clients that trigger 15 or more <code className="font-mono">429</code>{" "}
          rate-limit blocks within 60 seconds are automatically banned for 5
          minutes.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3">Service</th>
            <th className="px-4 py-3">Client ID / IP</th>
            <th className="px-4 py-3 text-right">429 Blocks</th>
            <th className="px-4 py-3">Banned At</th>
            <th className="px-4 py-3 text-right">Expires In</th>
            <th className="px-4 py-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {bans.map((ban) => {
            const rowKey = `${ban.serviceSlug}:${ban.clientIdentifier}`;
            const isBusy = busyKey === rowKey;
            return (
              <tr key={rowKey} className="hover:bg-slate-50/80">
                <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                  {ban.serviceSlug}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-rose-700">
                  {ban.clientIdentifier}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                  {ban.blockCount}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-500 tabular-nums">
                  {formatDateTime(ban.bannedAt)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-amber-700 tabular-nums">
                  {formatTtl(ban.ttlSeconds)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button
                    type="button"
                    disabled={!gatewayOnline || isBusy}
                    onClick={() => void handleUnban(ban)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldOff className="h-3.5 w-3.5" />
                    {isBusy ? "Unbanning..." : "Unban"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
