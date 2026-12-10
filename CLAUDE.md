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
