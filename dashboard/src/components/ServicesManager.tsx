import { useState, type FormEvent } from "react";
import { Check, Code2, Copy, Eye, EyeOff, Plus, Trash2, X } from "lucide-react";
import type { CreateServiceInput, ServiceRoute } from "../types";
import { CodeIntegrationModal } from "./CodeIntegrationModal";

interface ServicesManagerProps {
  services: ServiceRoute[];
  gatewayOnline: boolean;
  onCreateService: (input: CreateServiceInput) => Promise<void>;
  onToggleActive: (service: ServiceRoute) => Promise<void>;
  onDeleteService: (service: ServiceRoute) => Promise<void>;
}

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 12) {
    return `${apiKey.slice(0, 4)}••••`;
  }
  return `${apiKey.slice(0, 10)}••••••••${apiKey.slice(-4)}`;
}

export function ServicesManager({
  services,
  gatewayOnline,
  onCreateService,
  onToggleActive,
  onDeleteService,
}: ServicesManagerProps) {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [snippetService, setSnippetService] = useState<ServiceRoute | null>(
    null
  );

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [name, setName] = useState<string>("");
  const [slug, setSlug] = useState<string>("");
  const [slugTouched, setSlugTouched] = useState<boolean>(false);
  const [targetBaseUrl, setTargetBaseUrl] = useState<string>("");
  const [maxRequests, setMaxRequests] = useState<string>("10");
  const [windowSeconds, setWindowSeconds] = useState<string>("10");
  const [customApiKey, setCustomApiKey] = useState<string>("");
  const [isActive, setIsActive] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  function resetForm(): void {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setTargetBaseUrl("");
    setMaxRequests("10");
    setWindowSeconds("10");
    setCustomApiKey("");
    setIsActive(true);
    setFormError(null);
  }

  function handleNameChange(value: string): void {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyName(value));
    }
  }

  async function handleCopyKey(service: ServiceRoute): Promise<void> {
    try {
      await navigator.clipboard.writeText(service.apiKey);
      setCopiedId(service.id);
      setTimeout(() => {
        setCopiedId((current) => (current === service.id ? null : current));
      }, 1500);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleToggle(service: ServiceRoute): Promise<void> {
    setBusyId(service.id);
    try {
      await onToggleActive(service);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(service: ServiceRoute): Promise<void> {
    setBusyId(service.id);
    try {
      await onDeleteService(service);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setFormError(null);

    const parsedMax = Number(maxRequests);
    const parsedWindow = Number(windowSeconds);

    if (!name.trim()) {
      setFormError("Service name is required.");
      return;
    }
    if (!slug.trim()) {
      setFormError("URL slug is required.");
      return;
    }
    if (!targetBaseUrl.trim()) {
      setFormError("Target Base URL is required.");
      return;
    }
    if (!Number.isInteger(parsedMax) || parsedMax <= 0) {
      setFormError("Max requests must be a positive integer.");
      return;
    }
    if (!Number.isInteger(parsedWindow) || parsedWindow <= 0) {
      setFormError("Window seconds must be a positive integer.");
      return;
    }

    const payload: CreateServiceInput = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      targetBaseUrl: targetBaseUrl.trim(),
      maxRequests: parsedMax,
      windowSeconds: parsedWindow,
      isActive,
    };

    if (customApiKey.trim().length > 0) {
      payload.apiKey = customApiKey.trim();
    }

    setIsSubmitting(true);
    try {
      await onCreateService(payload);
      resetForm();
      setIsModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to register service"
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-4 py-3">
        <p className="text-xs text-slate-600">
          {services.length} registered{" "}
          {services.length === 1 ? "route" : "routes"} — changes immediately
          invalidate Redis route cache.
        </p>
        <button
          type="button"
          disabled={!gatewayOnline}
          onClick={() => {
            resetForm();
            setIsModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <Plus className="h-3.5 w-3.5" />
          Register New Service
        </button>
      </div>

      {services.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm font-medium text-slate-700">
            No protected services configured
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Register New Service&rdquo; to protect any upstream
            HTTP API.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Proxy Slug</th>
                <th className="px-4 py-3">Upstream Target</th>
                <th className="px-4 py-3">API Key</th>
                <th className="px-4 py-3">Rate Limit</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {services.map((service) => {
                const isRevealed = Boolean(revealedIds[service.id]);
                const isCopied = copiedId === service.id;
                const isBusy = busyId === service.id;

                return (
                  <tr
                    key={service.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {service.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700">
                      /proxy/{service.slug}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3 font-mono text-slate-600">
                      {service.targetBaseUrl}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700">
                        <span>
                          {isRevealed
                            ? service.apiKey
                            : maskApiKey(service.apiKey)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({
                              ...prev,
                              [service.id]: !prev[service.id],
                            }))
                          }
                          title={isRevealed ? "Hide key" : "Reveal key"}
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                        >
                          {isRevealed ? (
                            <EyeOff className="h-3 w-3" />
                          ) : (
                            <Eye className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyKey(service)}
                          title="Copy API key"
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                        >
                          {isCopied ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700 tabular-nums">
                      {service.maxRequests} req / {service.windowSeconds}s
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={service.isActive}
                        disabled={!gatewayOnline || isBusy}
                        onClick={() => void handleToggle(service)}
                        className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                          service.isActive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            service.isActive ? "bg-emerald-500" : "bg-slate-400"
                          }`}
                        />
                        {service.isActive ? "Active" : "Paused"}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSnippetService(service)}
                          title={`Code integration for ${service.name}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          Code Integration
                        </button>
                        <button
                          type="button"
                          disabled={!gatewayOnline || isBusy}
                          onClick={() => void handleDelete(service)}
                          title={`Delete ${service.name}`}
                          className="inline-flex items-center gap-1 rounded-md border border-transparent px-2 py-1 text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {snippetService && (
        <CodeIntegrationModal
          service={snippetService}
          onClose={() => setSnippetService(null)}
        />
      )}

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="register-service-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3
                  id="register-service-title"
                  className="text-sm font-semibold text-slate-900"
                >
                  Register New Service
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Route and rate-limit any live upstream URL through ShieldGate
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4 p-5"
            >
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="svc-name"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Service Name
                  </label>
                  <input
                    id="svc-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="JSONPlaceholder Users"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="svc-slug"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Route Slug
                  </label>
                  <input
                    id="svc-slug"
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(e.target.value);
                    }}
                    placeholder="users-api"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="svc-url"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Target Base URL
                </label>
                <input
                  id="svc-url"
                  type="url"
                  required
                  value={targetBaseUrl}
                  onChange={(e) => setTargetBaseUrl(e.target.value)}
                  placeholder="https://jsonplaceholder.typicode.com"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="svc-max"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Max Requests
                  </label>
                  <input
                    id="svc-max"
                    type="number"
                    min={1}
                    required
                    value={maxRequests}
                    onChange={(e) => setMaxRequests(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="svc-window"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Window (seconds)
                  </label>
                  <input
                    id="svc-window"
                    type="number"
                    min={1}
                    required
                    value={windowSeconds}
                    onChange={(e) => setWindowSeconds(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="svc-apikey"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  API Key{" "}
                  <span className="font-normal text-slate-400">
                    (optional — leave blank to auto-generate)
                  </span>
                </label>
                <input
                  id="svc-apikey"
                  type="text"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder="sg_live_..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-900"
                />
                Enable route immediately
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {isSubmitting ? "Registering..." : "Create Route"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
