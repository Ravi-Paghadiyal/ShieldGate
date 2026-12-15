# ShieldGate

**ShieldGate** is a multi-tenant API Rate Limiter Gateway, Dynamic Reverse Proxy, and real-time Observability Dashboard. It enforces atomic rate limits in Redis using custom Lua scripts, caches and manages protected upstream routes in PostgreSQL via Prisma, and streams live proxy telemetry to a React dashboard over Socket.io.

**Live Dashboard:** https://shieldgate-psi.vercel.app/

---

## Architecture

```text
Client / Traffic Simulator
        │  HTTP + x-api-key
        ▼
┌──────────────────────────────────────────────────────────┐
│  Gateway (Express + TypeScript + http-proxy-middleware)  │
│  • Route resolution & 60s Redis cache                    │
│  • Atomic Lua rate limiting (Token / Fixed / Sliding)    │
│  • Fail-open fallback when Redis is unavailable          │
│  • Socket.io telemetry + async PostgreSQL logging        │
└───────────────┬──────────────────────────┬───────────────┘
                │                          │
                ▼                          ▼
     Upstash / Redis (ioredis)   Neon / PostgreSQL (Prisma)
                ▲
                │  REST (/admin/*) + Socket.io
┌───────────────┴──────────────────────────────────────────┐
│  Dashboard (React + Vite + TypeScript + Tailwind +       │
│             Recharts + Socket.io Client)                 │
└──────────────────────────────────────────────────────────┘
```

### Repository Structure

```text
.
├── gateway/                 # Express reverse proxy, rate limiter & admin API
│   ├── prisma/
│   │   ├── schema.prisma    # ServiceRoute & RequestLog models
│   │   └── seed.ts          # Seeds initial demo-store route
│   └── src/
│       ├── index.ts         # HTTP server, Socket.io, CORS & dynamic proxy
│       ├── db.ts            # PrismaClient singleton
│       ├── state.ts         # Active in-memory rate-limit algorithm state
│       ├── telemetry.ts     # Socket.io emitter & RequestLog persistence
│       ├── types.ts         # Shared backend interfaces & algorithm types
│       ├── middleware/
│       │   └── rateLimiter.ts
│       ├── redis/
│       │   ├── client.ts    # ioredis client (TLS support for rediss://)
│       │   └── luaScripts.ts# TOKEN_BUCKET, FIXED_WINDOW, SLIDING_WINDOW
│       └── routes/
│           └── admin.ts     # /admin/* REST endpoints
└── dashboard/               # Real-time control plane & traffic simulator UI
    └── src/
        ├── App.tsx
        ├── api.ts
        ├── types.ts
        └── components/
            ├── HeaderBar.tsx
            ├── KpiCards.tsx
            ├── TrafficChart.tsx
            ├── TrafficSimulator.tsx
            ├── LiveLogsTable.tsx
            └── ServicesManager.tsx
```

---

## Key Features

- **Atomic Redis Lua Rate Limiting:** Supports three algorithms with zero race conditions via `redis.eval`:
  - `TOKEN_BUCKET` — Smooth burst-tolerant refill rate (`HSET` + `PEXPIRE`)
  - `FIXED_WINDOW` — Counter per fixed epoch bucket (`INCR` + `EXPIRE`)
  - `SLIDING_WINDOW` — Exact rolling-window tracking (`ZREMRANGEBYSCORE` + `ZCARD` + `ZADD`)
- **Hot-Swappable Algorithms:** Switch algorithms live via `POST /admin/algorithm`; changes sync across all connected dashboards via Socket.io (`algorithm_changed`).
- **Fail-Open Resilience:** If Redis disconnects or errors, the gateway sets `X-RateLimit-Mode: FAIL-OPEN` and continues proxying traffic without downtime.
- **Dynamic Multi-Tenant Proxy:** Register, pause/resume, or delete upstream API routes at runtime (`/proxy/:slug/*`). Route lookups are cached in Redis for 60 seconds and invalidated on edits.
- **Real-Time Dashboard:**
  - Live Gateway & Redis status pill
  - Real-time KPI cards (Total Requests, Allowed `200`, Blocked `429`, Avg Latency)
  - Rolling 30-second Recharts streaming area chart (1-second buckets)
  - Built-in concurrent Traffic Simulator (`5–100` requests, `1–20` workers)
  - Scrolling Live Request Logs & Protected Services Manager modal

---

## Tech Stack

- **Backend (`gateway/`):** Node.js, TypeScript, Express 4, `http-proxy-middleware`, Socket.io, `ioredis`, Prisma ORM (PostgreSQL)
- **Frontend (`dashboard/`):** React 18, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons, `socket.io-client`
- **Infrastructure:** Neon (PostgreSQL) & Upstash (Redis)

---

## Local Development

### Prerequisites

- Node.js 20+ (tested on Node v22)
- A PostgreSQL database (e.g., [Neon](https://neon.com))
- A Redis instance (e.g., [Upstash](https://upstash.com) or local Redis)

### 1. Configure & Start the Gateway

```bash
cd gateway
npm install
```

Create `gateway/.env`:

```env
PORT=4000
REDIS_URL=rediss://default:<password>@<host>:6379
DATABASE_URL=postgresql://<user>:<password>@<host>/<db>?sslmode=require
CORS_ORIGIN=http://localhost:5173
```

Push the Prisma schema, seed the default route, and start the server:

```bash
npm run db:push
npm run db:seed
npm run dev
```

The default seed creates:
- **Service:** `Demo Store` (`demo-store`)
- **Target:** `https://dummyjson.com`
- **API Key:** `sg_live_demo123`
- **Limit:** `5` requests per `10` seconds

### 2. Configure & Start the Dashboard

```bash
cd dashboard
npm install
```

Create `dashboard/.env` (or copy `dashboard/.env.example`):

```env
VITE_GATEWAY_URL=http://localhost:4000
```

Start the Vite dev server:

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## API Reference

### Proxy & Health

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Gateway liveness probe (`{"status":"ok"}`) |
| `ANY` | `/proxy/:slug/*` | Proxies request to the registered `targetBaseUrl` (requires `x-api-key` header) |

Response headers returned on rate-limited proxy calls:
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Algorithm`
- `Retry-After` (on `429 Too Many Requests`)
- `X-RateLimit-Mode: FAIL-OPEN` (when Redis is unavailable)

### Admin API

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/admin/status` | Gateway status, Redis connection state, active algorithm, uptime |
| `POST` | `/admin/algorithm` | Set active algorithm (`TOKEN_BUCKET`, `FIXED_WINDOW`, or `SLIDING_WINDOW`) |
| `GET` | `/admin/services` | List all registered `ServiceRoute` entries |
| `POST` | `/admin/services` | Register a new protected service route |
| `PATCH` | `/admin/services/:id` | Update route fields, toggle `isActive`, or set `regenerateKey: true` |
| `DELETE` | `/admin/services/:id` | Delete a service route and invalidate its Redis cache |
| `POST` | `/admin/redis/reset` | Flush all live `rl:*` rate-limit keys in Redis |
| `GET` | `/admin/stats` | Aggregate counts, average latency, and latest 50 `RequestLog` records |

---

## Deployment

> **Security note:** Before pushing to GitHub, ensure `.gitignore` excludes `.env`, `node_modules/`, and `dist/` so database and Redis credentials are never committed. Also consider adding authentication in front of `/admin/*` before exposing the gateway publicly.

### Backend (`gateway/`) — Render / Railway / Fly.io

- **Root Directory:** `gateway`
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/health`
- **Environment Variables:** `DATABASE_URL`, `REDIS_URL`, `CORS_ORIGIN` (`https://<your-dashboard-domain>`)

Run `npm run db:push` and `npm run db:seed` once against your production database.

### Frontend (`dashboard/`) — Vercel / Netlify / Cloudflare Pages

- **Root Directory:** `dashboard`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** `VITE_GATEWAY_URL=https://<your-gateway-domain>`
