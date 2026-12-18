"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EventLog } from "@/live/EventLog";
import { agentName, formatCost, formatPercent as percent, formatTime } from "@/live/format";
import { LaneLegend, Lanes } from "@/live/Lanes";
import type { LinkedFinding } from "./analyze";
import { FindingList } from "./FindingList";
import type { RunPage } from "./load";
import { StepDetail } from "./StepDetail";
import { Summary } from "./Summary";

const runner: Record<string, string> = { "claude-code": "Claude Code -tilaus", api: "Claude API" };

/** One recorded run: the live view's lanes and log, plus step details, findings with verdicts and a summary. */
export function TraceViewer({ run, initialStep }: { run: RunPage; initialStep: string | null }) {
  const { view, header } = run;
  const [agent, setAgent] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(initialStep);
  const detail = useRef<HTMLDivElement>(null);

  const calls = useMemo(() => new Map(view.calls.map((c) => [c.key, c])), [view.calls]);
  const findingOf = useMemo(() => new Map(run.findings.filter((f) => f.stepKey).map((f) => [f.stepKey!, f])), [run.findings]);
  const log = useMemo(() => (agent ? view.log.filter((i) => i.agent === agent) : view.log), [view.log, agent]);
  const selected = step ? calls.get(step) : undefined;

  function select(key: string, reveal = false) {
    setStep(key);
    const call = calls.get(key);
    // The step can be linked to: ?askel=<line of the trace>.
    if (call?.seq !== undefined) window.history.replaceState(null, "", `?askel=${call.seq}`);
    if (agent && call && call.agent !== agent) setAgent(null);
    if (reveal) detail.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function showFinding(f: LinkedFinding) {
    if (f.id !== undefined) document.getElementById(`loydos-${f.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const started = new Date(header.startedAt);
  const cost = view.costUsd;

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm">
            <a href="/ajot" className="font-medium text-primary underline underline-offset-4">
              Ajot
            </a>
            <span className="text-muted-foreground"> / {run.id}</span>
            <span className="text-muted-foreground"> · </span>
            <a href={`/vertaa?a=${encodeURIComponent(run.id)}`} className="font-medium text-primary underline underline-offset-4">
              Vertaa toiseen ajoon
            </a>
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-primary">Ajon jälki</h1>
          <p className="text-muted-foreground">
            {started.toLocaleString("fi-FI", { dateStyle: "medium", timeStyle: "short" })} · {runner[header.runner] ?? header.runner} · {header.model} (
            {header.effort}) · {header.url}
          </p>
          <p className="text-sm text-muted-foreground">
            Promptit {header.promptsVersion} · työkalukuvaukset {header.descriptionsVersion}
            {header.bugs && ` · ${header.bugs.length} bugia päällä`}
          </p>
          {run.source === "example" && <p className="mt-1 text-sm font-semibold text-warn">Esimerkkidataa: tämä ajo on keksitty näkymän kehittämistä varten.</p>}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <Stat label="Kesto" value={formatTime(view.elapsedMs)} />
          <Stat label="Hinta" value={formatCost(cost)} />
          <Stat label="Löydöksiä" value={String(run.findings.length)} />
          {run.score && (
            <>
              <Stat label="Recall" value={percent(run.score.recall)} />
              <Stat label="Precision" value={percent(run.score.precision)} />
            </>
          )}
        </dl>
      </header>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="font-bold">Agentit ajan funktiona</h2>
          <LaneLegend />
        </div>
        <Lanes view={view} selected={agent} onSelect={setAgent} step={{ selected: step, onSelect: (key) => select(key) }} />
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <Card>
          <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-4 py-2">
            <h2 className="font-bold">{agent ? `Tapahtumat: ${agentName(agent)}` : "Tapahtumat"}</h2>
            {agent && (
              <Button variant="outline" onClick={() => setAgent(null)}>
                Näytä kaikki agentit
              </Button>
            )}
          </div>
          <EventLog items={log} select={{ selected: step, onSelect: (key) => select(key) }} className="h-[40rem]" />
        </Card>

        <div ref={detail} className="scroll-mt-4 lg:sticky lg:top-4">
          <Card className="lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            <h2 className="flex min-h-14 items-center border-b border-border px-4 py-2 font-bold">Askel</h2>
            <StepDetail
              call={selected}
              finding={step ? findingOf.get(step) : undefined}
              screenshotSrc={(path) => `/ajot/${encodeURIComponent(run.id)}/kuvat/${path}`}
              onShowFinding={showFinding}
            />
          </Card>
        </div>
      </div>

      <section aria-labelledby="findings-title" className="space-y-3">
        <div>
          <h2 id="findings-title" className="text-xl font-bold">
            Löydökset
          </h2>
          <p className="text-sm text-muted-foreground">
            Jokainen löydös on linkitetty askeleeseen, joka sen tallensi: avaa askel ja katso, mitä agentti näki ja kirjoitti ennen sitä.
          </p>
        </div>
        <FindingList findings={run.findings} symptoms={run.symptoms} judged={run.judged} selectedStep={step} onShowStep={(key) => select(key, true)} />
      </section>

      <section aria-labelledby="summary-title" className="space-y-3">
        <h2 id="summary-title" className="text-xl font-bold">
          Yhteenveto
        </h2>
        <Summary summary={run.summary} onShowStep={(key) => select(key, true)} />
      </section>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}
