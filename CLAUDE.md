# BugHound

Multi-agent QA lab: a team of AI agents explores a web app, finds bugs and reports them. Portfolio project and basis for a thesis on MCP tool design and agent evaluation.

## Architecture

* `apps/bugikauppa` – Demo web shop under test. Every planted bug is behind a flag in `bugs.config.ts` (e.g. `BUG_DISCOUNT_STACKS`). With all flags off the app must be bug-free.
* `apps/dashboard` – Web UI: start a run, watch agents live, view findings and eval scores.
* `packages/orchestrator` – Splits a run into jobs and puts them on the task queue (workers, retries, dead letter queue).
* `packages/agents` – Planner (writes test plan), Testers (run in parallel via Playwright MCP), Reporter (deduplicates and summarizes).
* `packages/findings-mcp` – Our own MCP server. Tools: `create_finding`, `list_findings`, `get_test_plan`, `save_test_plan`.
* `evals/` – Eval runner: turns bug flags on, runs BugHound, compares findings to the ground truth, outputs recall, precision and cost.

## Stack

TypeScript monorepo (pnpm workspaces). Next.js for both apps. SQLite (via Drizzle) locally. Agents use the Claude API + MCP TypeScript SDK. Tests with Vitest and Playwright.

## Frontends

* **Bugikauppa** is an ordinary small web shop: keep it simple (plain CSS, no UI library).
* **Dashboard** is what the demo shows, so put the effort there. Stack: Next.js App Router + TypeScript, Tailwind CSS + shadcn/ui, Recharts for eval charts.
* Dashboard views (4):
  1. **Runs** – list of past runs (date, findings, cost) and a "New run" button.
  2. **New run** – choose target URL, enabled bug flags and number of agents.
  3. **Live run** – the most important demo view: each agent's tool calls on a real-time timeline, findings appearing as cards, with Playwright screenshots. Source of the README demo GIF.
  4. **Evals** – recall, precision and cost per run as charts, to see whether a change improved results.
* Live updates: the orchestrator sends events ("agent clicked", "finding saved") as Server-Sent Events; the frontend listens. SSE, not WebSockets – data only flows server → browser.
* Build the dashboard only once agents work (step 7), so the real data is known. Start with the Live run view on mock data, then wire it to the real SSE stream.
* Use Playwright MCP to screenshot the dashboard and fix its layout.

## Rules

* Build in small steps; each step ends with passing tests and a commit.
* Agents may only touch the app under test through MCP tools – never direct DB access.
* Tool descriptions in `findings-mcp` are part of the research: keep them in one file and version changes.
* Never commit secrets. API keys live in `.env` (gitignored); `.env.example` lists the names.
* Bugs must never leak into agent prompts or tool descriptions (that would spoil the evals).
* Write README sections as features land, so the repo is always presentable.

## Commands

* `pnpm dev` – run everything locally
* `pnpm test` – unit and integration tests
* `pnpm eval` – full eval run against Bugikauppa
