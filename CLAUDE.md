# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**重要规则：所有回复必须使用中文。**

## Project Overview

低空物流仿真平台 (Low-Altitude Logistics Simulation Platform) — a 3D simulation platform for UAV/UGV logistics delivery. This repository contains the **frontend only**. The backend (FastAPI/Python) is built by a separate developer ("Developer A"). The project's 10-week development plan and detailed architecture are documented in `设计文档/` and `前端开发安排与第一周计划.md`.

## Commands

All commands run from `frontend/`:

```bash
npm run dev          # Start Vite dev server on :5173, proxy /api & /ws to :8000
npm run build        # Type-check (vue-tsc) then Vite production build
npm run preview      # Preview production build locally
npm run lint         # ESLint --fix on .ts/.tsx/.vue
npm run format       # Prettier on src/**/*.{ts,tsx,vue,css,json}
```

No test runner is set up yet (Vitest + Playwright planned for Phase 3, Week 9).

## Tech Stack

| Concern | Choice |
|---------|--------|
| Framework | Vue 3 + TypeScript (`<script setup>` Composition API) |
| Build | Vite 8 |
| State management | Pinia 4 (Composition store style) |
| UI library | Element Plus 2 |
| 3D map | CesiumJS 1.140 (loaded directly, **not** via vite-plugin-cesium) |
| Charts | ECharts 6 (tree-shook by registering needed components at use site) |
| HTTP | axios with interceptors |
| WebSocket | Native WebSocket via `useWebSocket` composable |
| Icons | `@element-plus/icons-vue` (all registered globally in `main.ts`) |

## Architecture

### Directory Structure

```
frontend/src/
├── api/            # axios API modules (client + per-resource modules)
├── components/     # Reusable components (layout/, map/, common/, charts/)
├── composables/    # Vue Composables (useWebSocket, useECharts)
├── pages/          # 6 page components, lazy-loaded via router
├── stores/         # Pinia stores (scenarioStore, simulationStore, mapStore)
├── types/          # TS type definitions (mirrors backend Pydantic schemas)
└── utils/          # coord.ts (WGS84↔ENU, Haversine), format.ts
```

### 6 Pages (Vue Router, lazy-loaded)

| Route | Page | Status |
|-------|------|--------|
| `/scenario-config` | 场景配置 — map editing, templates, import/export | Placeholder |
| `/simulation-console` | 仿真控制台 — Cesium map + ECharts panel, simulation controls | Demo with sample charts |
| `/order-management` | 订单管理 — order CRUD, batch import, status tracking | Placeholder |
| `/vehicle-management` | 运力管理 — UAV/UGV config tables | Placeholder |
| `/algorithm-experiment` | 算法实验 — algorithm selection, param forms, results comparison | Placeholder |
| `/result-replay` | 结果回放 — timeline player, trajectory replay, metrics charts | Placeholder |

### Path Aliases

Defined in both `vite.config.ts` and `tsconfig.app.json`:

```
@/ → src/
@api/ → src/api/
@components/ → src/components/
@composables/ → src/composables/
@pages/ → src/pages/
@stores/ → src/stores/
@utils/ → src/utils/
```

### Pinia Stores (Composition style)

- **`useScenarioStore`** — current scenario package, layer objects, layer visibility toggles, editing state
- **`useSimulationStore`** — run status, speed, simulation time, metrics, events, entity snapshots. Processes WebSocket `simulation_status` messages with sequence-number dedup. Note: entity snapshots are updated via polling (GET `/simulation-runs/{id}/status`), not WebSocket.
- **`useMapStore`** — camera position/orientation, selected/hovered entity, map ready flag

### API Layer

`api/client.ts` — Axios instance with:
- Base URL from `VITE_API_BASE_URL` (default `/api/v1`), 30s timeout
- Request interceptor (placeholder for auth token)
- Response interceptor: maps HTTP status codes and backend business error codes to Chinese user-facing messages via `ElMessage.error`. Special handling for 422 validation errors (field-level detail display).

API modules (`scenarios.ts`, `runs.ts`, `imports.ts`) each import the shared `client` and export typed functions. Backend REST endpoints:

- `GET/POST /api/v1/scenarios`, `PATCH/DELETE /scenarios/{id}`, `POST /scenarios/{id}/publish|validate|regenerate|export`
- `GET/POST /scenarios/{id}/objects/{type}`, `PATCH/DELETE /scenarios/{id}/objects/{type}/{objectId}`
- `POST /api/v1/simulation-runs`, `POST /simulation-runs/{id}/control` (start/pause/resume/stop/reset), `GET /simulation-runs/{id}/status|result`
- `POST /api/v1/imports/preview`, `POST /imports/{previewId}/confirm`

**Important**: The backend currently has no `step` (single-step) or event injection endpoints. Frontend polls for status/entity data rather than receiving it via WebSocket.

### WebSocket

`useWebSocket(url, options)` composable provides:
- Auto-connect on creation, exponential backoff reconnection (max 5 retries)
- Sequence number deduplication per message
- Ping/pong heartbeat every 15s
- Message dispatch via `onMessage(topic, payload)` callback
- Auto-disconnect on component unmount

The backend only pushes `simulation_status` messages (no real-time position, trajectory, or metrics). The store's `handleWsMessage()` processes these.

### CesiumMap Component

`components/map/CesiumMap.vue` — base wrapper around `Cesium.Viewer`:
- Uses OpenStreetMap tiles as default imagery (no Cesium Ion token required for basic maps)
- Stripped-down viewer (no animation/timeline/baseLayerPicker/geocoder/homeButton, etc.)
- Emits `ready`, `click` (coordinate pick), `cameraChanged`
- Exposes `getViewer()`, `flyTo()` and `lookAt()` via `defineExpose`
- Terrain is opt-in via `terrain` prop (requires Ion token)
- `lon` / `lat` are **required** props — the component deliberately has no default location.
  Use `DEFAULT_CENTER` from `@utils/coord` (Shanghai) and derive camera height with
  `altitudeForSpanKm(km)` from `@utils/cesium-helpers`. `flyTo()` puts the *camera* at
  lon/lat (off-center when tilted); `lookAt()` keeps the target dead center.

### ECharts Usage Pattern

ECharts is tree-shaken: each consumer imports `echarts/core` and registers only the chart types and components needed. The `useECharts` composable wraps init/setOption/resize/dispose. The `SimulationConsole` page demonstrates both patterns (direct `echarts.init` + `useECharts` composable).

### Coordinate System

`utils/coord.ts`:
- `wgs84ToENU(point, origin)` — WGS84 to local East-North-Up meters (for local math)
- `haversineDistance(a, b)` — spherical distance in meters

All coordinates use `GeoCoordinate { lon, lat, altitude_m? }` matching the backend field names.

### Frontend Algorithm Responsibilities

Per the design docs, Developer B (frontend) also implements browser-side baseline algorithms:
- UAV path planning: grid-based A\* on road-network/graph nodes
- UGV shortest path: Dijkstra baseline
- UAV-UGV rendezvous point selection baseline

These are planned for Phase 3 (Weeks 6-8) and should live under `src/algorithms/` or similar.

## Environment Variables

Copy `frontend/.env.example` to `frontend/.env`:

| Variable | Purpose |
|----------|---------|
| `VITE_API_BASE_URL` | Backend API base (default `/api/v1`, proxied to `:8000`) |
| `VITE_WS_URL` | WebSocket URL (default `ws://localhost:8000/ws`) |
| `VITE_CESIUM_ION_TOKEN` | Cesium Ion token (needed for terrain; basic maps work without it) |
| `VITE_APP_TITLE` | App title shown in header |
| `VITE_SIM_REFRESH_RATE` | Simulation status polling frequency in Hz (default 5) |

## Project State

The foundation is complete (Phase 1, Week 1): project scaffold, CesiumJS + ECharts integration, router with 6 lazy-loaded pages, Layout (Header/Sidebar/Main), Pinia stores, axios client with error handling, WebSocket composable, TypeScript types aligned with backend contract, and coordinate utilities. All pages except `SimulationConsole` are placeholders. The `SimulationConsole` page has a demo with live Cesium map, sample ECharts charts, camera tracking, and click-to-pick coordinates.

**Next**: The 4-day sprint plan (`四天冲刺开发计划.md`) covers Week 2 Scenario Config page implementation:
- Day 1: `cesium-helpers.ts` (entity CRUD helpers), `MapLayerToggle.vue`, `TemplateGenerate.vue`
- Day 2: `MapEditor.vue` toolbar + point object placement/move, `CoordinatePicker`, `TimeWindowPicker`, `GeoJSONEditor`, A* pathfinding skeleton (`utils/pathfinding.ts`)
- Day 3: Polygon drawing (no-fly zones, height zones), layer toggle ↔ map sync, auto-save composable
- Day 4: `PropertyPanel.vue`, undo/redo (command pattern in scenarioStore), CSV/JSON import/export wizard, scenario publish

## Code Style

ESLint flat config (`frontend/eslint.config.js`): Vue + TypeScript + Prettier. Key rules:
- `vue/multi-word-component-names: off`, `no-console: warn` (allows warn/error), `@typescript-eslint/no-unused-vars: warn` (prefix unused args with `_`)
- Prettier (`.prettierrc`): `semi: true`, `singleQuote: true`, `printWidth: 100`, `trailingComma: "all"`, `arrowParens: "always"`, LF line endings

## Cesium Static Assets

Cesium static resources (Workers, Assets, Widgets) are copied to `frontend/public/cesium/`. The Vite config sets `CESIUM_BASE_URL: '/cesium'` so Cesium loads these at runtime. Do **not** use `vite-plugin-cesium` — the project loads Cesium directly.

## Design Docs

- `设计文档/低空物流仿真平台规划_v1.0.docx` — full platform design (backend + frontend)
- `设计文档/低空物流平台_前后端对接文档_v1.0.docx` — frontend-backend API contract
- `设计文档/详细分工规划_v1.0.docx` — detailed division of work between developers A and B
- `前端开发安排与第一周计划.md` — 10-week frontend development plan with day-by-day breakdown for Week 1
- `四天冲刺开发计划.md` — 4-day sprint plan for Week 2 Scenario Config page (next up)
