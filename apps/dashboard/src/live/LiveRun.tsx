"use client";

import type { TraceLine } from "@bughound/orchestrator";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EventLog } from "./EventLog";
import { Findings } from "./Findings";
import { agentName, formatCost, formatTime } from "./format";
import { LaneLegend, Lanes } from "./Lanes";
import { buildRunView } from "./state";
import type { Run, RunEvent } from "./types";

/** How much faster than real time the mock run plays. */
const SPEED = 6;

/**
 * Plays a recorded event list as if it were arriving now. The real event stream
 * (SSE) will replace this hook; the rest of the page only sees events.
 */
function usePlayback(all: RunEvent[]) {
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(true);
  const finished = count >= all.length;

  useEffect(() => {
    if (!playing || finished) return;
    const wait = ((all[count]?.at ?? 0) - (all[count - 1]?.at ?? 0)) / SPEED;
    const timer = setTimeout(() => setCount((c) => c + 1), wait);
    return () => clearTimeout(timer);
  }, [all, count, playing, finished]);

  return {
    events: useMemo(() => all.slice(0, count), [all, count]),
    playing,
    finished,
    toggle: () => setPlaying((p) => !p),
    restart: () => {
      setCount(0);
      setPlaying(true);
    },
    skipToEnd: () => setCount(all.length),
  };
}

export function LiveRun({ run }: { run: Run }) {
  const playback = usePlayback(run.events);
  return (
    <RunScreen
      events={playback.events}
      about={`Testattava sovellus ${run.url}, malli ${run.model}`}
      budgetUsd={run.budgetUsd}
      notice={
        <p className="mt-1 text-sm font-semibold text-warn">
          Esimerkkidataa: yhtään ajoa ei ole nyt käynnissä. Kun ajo alkaa, tämä sivu näyttää sen.{" "}
          <a href="/ajot" className="text-primary underline underline-offset-4">
            Tallennetut ajot
          </a>
        </p>
      }
      controls={
        <>
          <Button className="w-28" onClick={playback.finished ? playback.restart : playback.toggle}>
            {playback.finished ? "Toista alusta" : playback.playing ? "Tauko" : "Jatka"}
          </Button>
          <Button variant="outline" onClick={playback.skipToEnd} disabled={playback.finished}>
            Näytä koko ajo
          </Button>
        </>
      }
    />
  );
}

interface RunScreenProps {
  events: readonly (RunEvent | TraceLine)[];
  /** One line under the title: what is tested, with which model. */
  about: string;
  budgetUsd?: number;
  /** Status line under it: example data, live, finished. */
  notice?: ReactNode;
  controls?: ReactNode;
  /** Where a screenshot of the run is served, given its path in the trace. */
  screenshotSrc?: (path: string) => string;
}

/** The live page itself; fed by the mock playback or by the run's event stream. */
export function RunScreen({ events, about, budgetUsd, notice, controls, screenshotSrc }: RunScreenProps) {
  const view = useMemo(() => buildRunView(events), [events]);
  const [selected, setSelected] = useState<string | null>(null);

  const mine = <T extends { agent: string }>(items: T[]) => (selected ? items.filter((i) => i.agent === selected) : items);
  const log = useMemo(() => (selected ? view.log.filter((i) => i.agent === selected) : view.log), [view.log, selected]);

  return (
    <main className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-primary">Live-ajo</h1>
          <p className="text-muted-foreground">{about}</p>
          {notice}
        </div>
        <dl className="flex gap-8">
          <Stat label="Aika" value={formatTime(view.elapsedMs)} />
          <Stat label="Löydöksiä" value={String(view.findings.length)} />
          <Stat label={budgetUsd === undefined ? "Hinta" : `Hinta, katto ${formatCost(budgetUsd)}`} value={formatCost(view.costUsd)} />
        </dl>
      </header>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="font-bold">Agentit</h2>
          <LaneLegend />
          <div className="flex gap-2">{controls}</div>
        </div>
        <Lanes view={view} selected={selected} onSelect={setSelected} />
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Card>
          <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-4 py-2">
            <h2 className="font-bold">{selected ? `Tapahtumat: ${agentName(selected)}` : "Tapahtumat"}</h2>
            {selected && (
              <Button variant="outline" onClick={() => setSelected(null)}>
                Näytä kaikki agentit
              </Button>
            )}
          </div>
          <EventLog items={log} {...(screenshotSrc ? { screenshotSrc } : {})} />
        </Card>
        <section aria-labelledby="findings-title" aria-live="polite">
          <h2 id="findings-title" className="flex min-h-14 items-center font-bold">
            Löydökset
          </h2>
          <Findings findings={mine(view.findings)} />
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-bold">{value}</dd>
    </div>
  );
}
