"use client";

import { useState } from "react";
import { Lanes } from "@/live/Lanes";
import type { RunView } from "@/live/state";
import { RunTag } from "./RunTag";

export interface TimelineRun {
  id: string;
  tag: "A" | "B";
  view: RunView;
}

/**
 * Both runs' lanes stacked on one time axis, so a difference in pacing shows
 * as a difference in length. A mark opens that step on the run's own page.
 */
export function CompareTimelines({ runs, spanMs }: { runs: TimelineRun[]; spanMs: number }) {
  return (
    <div className="divide-y-4 divide-muted">
      {runs.map((run) => (
        <RunLanes key={run.tag} run={run} spanMs={spanMs} />
      ))}
    </div>
  );
}

function RunLanes({ run, spanMs }: { run: TimelineRun; spanMs: number }) {
  const [agent, setAgent] = useState<string | null>(null);
  const seqOf = new Map(run.view.calls.map((c) => [c.key, c.seq]));
  const open = (key: string) => {
    const seq = seqOf.get(key);
    window.location.href = `/ajot/${encodeURIComponent(run.id)}${seq === undefined ? "" : `?askel=${seq}`}`;
  };
  return (
    <div>
      <p className="flex items-center gap-2 px-4 pt-3 text-sm font-semibold">
        <RunTag tag={run.tag} />
        <span className="truncate">{run.id}</span>
      </p>
      <Lanes view={run.view} selected={agent} onSelect={setAgent} step={{ selected: null, onSelect: open }} spanMs={spanMs} />
    </div>
  );
}
