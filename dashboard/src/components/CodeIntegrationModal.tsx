import { useState } from "react";
import { Check, Code2, Copy, X } from "lucide-react";
import { GATEWAY_URL } from "../api";
import type { ServiceRoute } from "../types";

interface CodeIntegrationModalProps {
  service: ServiceRoute;
  onClose: () => void;
}

type SnippetTab = "curl" | "javascript" | "python";

export function CodeIntegrationModal({
  service,
  onClose,
}: CodeIntegrationModalProps) {
  const [tab, setTab] = useState<SnippetTab>("curl");
  const [copied, setCopied] = useState<boolean>(false);

  const proxyEndpoint = `${GATEWAY_URL}/proxy/${service.slug}/items`;

  const snippets: Record<SnippetTab, string> = {
    curl: `curl -i "${proxyEndpoint}" \\
  -H "x-api-key: ${service.apiKey}" \\
  -H "x-client-id: user_123"`,
    javascript: `const response = await fetch("${proxyEndpoint}", {
  method: "GET",
  headers: {
    "x-api-key": "${service.apiKey}",
    "x-client-id": "user_123",
  },
});

if (response.status === 429) {
  const retryAfter = response.headers.get("Retry-After");
  console.warn(\`Rate limited. Retry after \${retryAfter}s\`);
}

if (response.status === 403 && response.headers.get("X-RateLimit-Ban")) {
  console.error("Client temporarily banned due to repeated abuse");
}

const data = await response.json();`,
    python: `import requests

url = "${proxyEndpoint}"
headers = {
    "x-api-key": "${service.apiKey}",
    "x-client-id": "user_123",
}

response = requests.get(url, headers=headers, timeout=10)

if response.status_code == 429:
    print("Rate limited, retry after:", response.headers.get("Retry-After"))
elif response.status_code == 403 and response.headers.get("X-RateLimit-Ban"):
    print("Client temporarily auto-banned")
else:
    print(response.json())`,
  };

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(snippets[tab]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="integration-modal-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
              <Code2 className="h-4 w-4" />
            </span>
            <div>
              <h3
                id="integration-modal-title"
                className="text-sm font-semibold text-slate-900"
              >
                Code Integration — {service.name}
              </h3>
              <p className="text-xs text-slate-500">
                Route requests via{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">
                  /proxy/{service.slug}
                </code>{" "}
                with per-client rate limiting
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close integration modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium">
              {(
                [
                  { id: "curl", label: "cURL" },
                  { id: "javascript", label: "JavaScript (fetch)" },
                  { id: "python", label: "Python" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setCopied(false);
                  }}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    tab === item.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Snippet
                </>
              )}
            </button>
          </div>

          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{snippets[tab]}</code>
          </pre>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              Per-Client Isolation:
            </span>{" "}
            Pass <code className="font-mono text-slate-800">x-client-id</code>{" "}
            to isolate rate-limit buckets per end-user, or omit it to fall back
            to the caller&apos;s IP address. Clients exceeding 15{" "}
            <code className="font-mono text-rose-700">429</code> responses
            within 60s are auto-banned for 5 minutes.
          </div>
        </div>
      </div>
    </div>
  );
}
