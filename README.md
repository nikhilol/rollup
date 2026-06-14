# Rollup

> Model your life as a graph. Fix what actually matters.

[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js&logoColor=white)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/nikhilol/rollup/issues)

---

<img src="rollup-demo.png" alt="Rollup — graph canvas showing life areas with critical path highlighted" width="100%" />

---

## Why this exists

Most tools treat goals in isolation — sleep in one app, finances in another, work metrics somewhere else. The connections are invisible: poor sleep tanks your focus, financial stress blocks clear thinking, one root cause quietly degrades half your life at once.

Rollup models your life as a **directed graph**. Goals connect to each other. Health scores roll up automatically. The system surfaces your critical path — the node that's most unhealthy and most blocking — so you always know what to fix first.

The AI goes further than logging. Tell it a goal and it breaks it down into the concrete habits and metrics that would actually move it. Describe a change in plain English and it restructures your graph. This isn't a habit tracker with a chatbot bolted on — the AI understands the full shape of your graph and helps you build it right.

---

## Features

- **Break it down** — stuck on a vague goal? Select any node and Rollup's AI decomposes it into 3–5 concrete children: habits with targets and schedules, metrics to track whether they're working, milestones to aim for. It knows the difference between "read more" and "20 pages before bed, tracked nightly."
- **AI chat** — describe what you want in plain English. The assistant creates nodes, logs entries, and restructures the graph using the full graph as context.
- **Critical path detection** — nodes with health below 40 that have 2+ dependents are flagged at the top. These are your highest-leverage fixes.
- **Automatic health rollup** — parent scores are the weighted average of their children's scores, recursively. No manual entry above the leaf level.
- **Cross-branch dependencies** — any node can depend on any other, even across subtrees. `Chess Practice` can depend on `Sleep Quality`. The graph shows you why.
- **Trajectory propagation** — `improving` / `declining` / `stagnating` bubbles up from leaves the same way health scores do.
- **Resource aggregation** — time, energy, and money costs sum automatically up the tree. See the true cost of any subtree at a glance.
- **Local-first** — all data lives in a SQLite file on your machine. No account, no sync, no cloud.

---

## Quick start

> [!NOTE]
> Requires Node 18+. No external services required.

```bash
git clone https://github.com/nikhilol/rollup
cd rollup
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

**Load an example graph** (35 nodes across 6 life domains):

```bash
npm run seed
```

**Enable AI chat** (optional — uses Claude API):

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." >> .env.local
```

---

## How it works

### The graph model

Every entity is a `Node`. Nodes connect via two kinds of edges:

| Edge type | Field | Direction | Meaning |
|-----------|-------|-----------|---------|
| Tree edge | `parentId` / `childIds` | Parent ↔ child | Hierarchical containment |
| Dependency edge | `dependencyIds` / `dependentIds` | Any → any | Cross-branch influence |

`EnrichedNode` extends `Node` with three computed fields — `computedHealthScore`, `computedTrajectory`, and `computedResourceConsumption` — derived by walking the graph on every read. Nothing is cached in the database, so the graph is always consistent.

### Node kinds

| Kind | Health is computed from | Tracks |
|------|------------------------|--------|
| `area` | Weighted avg of children | — |
| `habit` | Entry frequency vs. target | `boolean`, `%`, `minutes`, `hours`, `custom` |
| `metric` | `(current − start) / (target − start)` | Any numeric unit |
| `task` | Status + completion % | `not_started` → `in_progress` → `complete` |

### Health score algorithm

```
computeHealthScore(node):
  if leaf:
    task   → not_started: 25 · in_progress: 50 + completion/2 · complete: 100
    metric → clamp(((current − start) / (target − start)) × 100, 0, 100)
    other  → node.healthScore  (set manually or via logged entries)

  if parent:
    exclude cancelled tasks
    return Σ(child.health × child.weight) / Σ(child.weight)
```

Results are memoised per request. Cycle detection runs on all edge writes.

### Critical path

```
criticalPath = nodes where health < 40 AND dependents ≥ 2
```

The two thresholds are named constants (`CRITICAL_PATH_HEALTH_THRESHOLD`, `CRITICAL_PATH_MIN_DEPENDENTS`) and easy to adjust.

<details>
<summary>Trajectory propagation algorithm</summary>

Each leaf node stores a manual `trajectory`. Parent trajectories are inferred recursively:

```
computeTrajectory(node):
  if leaf → return node.trajectory

  counts = tally children's computed trajectories
  if improving  > 50% → "improving"
  if declining  > 50% → "declining"
  if all unknown       → "unknown"
  else                 → "stagnating"
```

</details>

<details>
<summary>Resource aggregation algorithm</summary>

```
computeResourceConsumption(node):
  if leaf → return node.resourceConsumption

  time  = Σ children's timeHoursPerWeek
  money = Σ children's money
  energy = max(children's energyLevel)   // low < medium < high
```

</details>

---

## REST API

<details>
<summary>All endpoints</summary>

All routes return JSON. Shapes match `Node` and `Entry` from `lib/types.ts`.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/nodes` | All enriched nodes |
| `POST` | `/api/nodes` | Create a node |
| `GET` | `/api/nodes/:id` | Single enriched node |
| `PATCH` | `/api/nodes/:id` | Update fields |
| `DELETE` | `/api/nodes/:id` | Delete node and edges |
| `GET` | `/api/graph/summary` | Roots, critical path, overall health |
| `GET` | `/api/entries/:nodeId` | Tracking history for a node |
| `POST` | `/api/entries` | Log a new entry |
| `GET` | `/api/chats` | List all chat sessions |
| `POST` | `/api/chats` | Create a chat session |
| `PATCH` | `/api/chats/:id` | Update chat title or messages |
| `POST` | `/api/ai/chat` | Natural-language graph operations |
| `POST` | `/api/ai/breakdown` | AI-suggested child node breakdown |

</details>

---

## Project structure

```
rollup/
├── app/
│   ├── page.tsx                    # Entry point
│   └── api/
│       ├── nodes/                  # Node CRUD
│       ├── entries/                # Entry log
│       ├── graph/summary/          # Graph-level stats
│       └── ai/chat/                # LLM operations
├── lib/
│   ├── types.ts                    # All type definitions
│   ├── graph.ts                    # Health · trajectory · critical path
│   ├── validation.ts               # Zod schemas
│   └── db/                         # SQLite + Drizzle
├── components/
│   ├── Dashboard.tsx               # Layout
│   ├── FlowCanvas.tsx              # React Flow canvas
│   ├── RightPanel.tsx              # Overview / Edit / Track tabs
│   ├── TrackPanel.tsx              # Entry log + 30-day chart
│   └── AiChat.tsx                  # Chat interface
└── scripts/
    └── seed.ts                     # Example graph (6 domains, 35 nodes)
```

---

## Data

SQLite at `~/.rollup/app.db`, outside the project tree so Next.js's file watcher never picks up WAL files. Schema applies automatically on startup — no migrations to run.

**Reset and reseed:**

```bash
rm ~/.rollup/app.db && npm run seed
```

---

## Stack

[Next.js 16](https://nextjs.org) · [React 19](https://react.dev) · [TypeScript 5](https://www.typescriptlang.org) · [SQLite](https://sqlite.org) · [Drizzle ORM](https://orm.drizzle.team) · [React Flow](https://reactflow.dev) by [xyflow](https://xyflow.com) · [Recharts](https://recharts.org) · [Tailwind CSS 4](https://tailwindcss.com) · [Zod](https://zod.dev) · [Claude API](https://anthropic.com)

---

## Contributing

This project follows an issue-first workflow: open an issue to propose your idea, discuss it, get agreement, then submit a PR. Please don't open a PR for significant new work without a linked issue — it's likely to be declined without prior discussion.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full process.

---

## License

[MIT](LICENSE)
