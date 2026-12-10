# BugHound

A team of AI agents explores a web app, finds bugs and reports them – and evals measure how well they do it.

> **Status:** early development. The monorepo skeleton runs; the demo shop, MCP server, agents and evals are next.

<!-- Demo: add a GIF here as soon as an agent finds its first bug (step 4). This is the most important section. -->

<!-- Results: small eval table once step 5 runs (bugs found, false positives, cost per run). Real numbers only. -->

## Architecture (planned)

```mermaid
flowchart LR
  O[Orchestrator<br>task queue] --> P[Planner]
  O --> T[Testers]
  O --> R[Reporter]
  T -- Playwright MCP --> S[Bugikauppa<br>demo shop]
  P & T & R -- findings MCP --> F[(Findings<br>and test plans)]
  E[Evals] -- toggle bug flags --> S
  E -- compare with ground truth --> F
```

A planner writes a test plan, testers explore the shop in parallel through a browser, and a reporter merges duplicate findings. Agents reach the app under test only through MCP tools.

## Tech

TypeScript (pnpm workspaces) · Next.js · MCP SDK · Playwright · Claude API · SQLite + Drizzle

## Getting started

Requires Node 24+ and pnpm 12.

```sh
git clone https://github.com/santerilamsa/Bughound.git
cd Bughound
pnpm install
pnpm dev    # shop: http://localhost:3000, dashboard: http://localhost:3001
pnpm test
```

<!-- Design decisions: 3–4 points once there is something to learn from (why our own MCP server, how tool descriptions affected results). -->

<!-- Roadmap and author: next steps, name, LinkedIn link. -->
