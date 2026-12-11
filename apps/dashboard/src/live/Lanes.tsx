import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { agentName, agentStatus, describeCall, formatCost, formatTime } from "./format";
import type { RunView } from "./state";

const columns = "md:grid-cols-[18rem_1fr_4.5rem]";

/** One row per agent on a shared time axis: who did what, and when, at a glance. */
export function Lanes({ view, selected, onSelect }: { view: RunView; selected: string | null; onSelect: (agent: string | null) => void }) {
  // Never shorter than half a minute, so the first marks do not fill the row.
  const span = Math.max(view.elapsedMs, 30_000);
  const left = (ms: number) => `${(ms / span) * 100}%`;
  const ticks = timeTicks(span);

  return (
    <div className="divide-y divide-border">
      {view.agents.length === 0 && <p className="px-4 py-3 text-muted-foreground">Ajo käynnistyy.</p>}
      {view.agents.map((agent) => {
        const status = agentStatus(agent);
        const active = selected === agent.id;
        return (
          <div key={agent.id} className={cn("grid items-center gap-x-4 gap-y-1 px-4 py-2", columns, active && "bg-browser/10")}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(active ? null : agent.id)}
              className="flex cursor-pointer items-center justify-between gap-2 text-left"
            >
              <span className="truncate font-semibold underline-offset-4 hover:underline">{agentName(agent.id)}</span>
              <Badge variant={status.tone}>{status.label}</Badge>
            </button>

            <div className="relative h-6" aria-hidden="true">
              {ticks.map((tick) => (
                <span key={tick} className="absolute inset-y-0 w-px bg-border/70" style={{ left: left(tick) }} />
              ))}
              {view.calls
                .filter((c) => c.agent === agent.id)
                .map((c) => (
                  <span
                    key={c.key}
                    title={`${formatTime(c.at)} ${describeCall(c)}`}
                    className={cn(
                      "absolute top-1 h-4 min-w-1 rounded-sm",
                      c.toolset === "browser" ? "bg-browser" : "bg-primary",
                      (c.result?.isError || c.interrupted) && "min-w-2 border-2 border-bug bg-card",
                      !c.result && !c.interrupted && "animate-pulse motion-reduce:animate-none",
                    )}
                    style={{ left: left(c.at), width: left((c.endAt ?? (c.interrupted ? c.at : view.elapsedMs)) - c.at) }}
                  />
                ))}
              {view.findings
                .filter((f) => f.agent === agent.id)
                .map((f) => (
                  <span
                    key={f.key}
                    title={`${formatTime(f.at)} ${f.title}`}
                    className="absolute top-1 z-10 size-4 -translate-x-1/2 rotate-45 rounded-[3px] border-2 border-card bg-bug"
                    style={{ left: left(f.at) }}
                  />
                ))}
            </div>

            <span className="text-right text-sm text-muted-foreground">{formatCost(agent.costUsd)}</span>
          </div>
        );
      })}

      <div className={cn("hidden gap-x-4 px-4 py-1 md:grid", columns)} aria-hidden="true">
        <span />
        <div className="relative h-4 text-xs tabular-nums text-muted-foreground">
          {ticks.map((tick) => (
            <span key={tick} className="absolute" style={{ left: left(tick) }}>
              {formatTime(tick)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** At most about six gridlines, on round times. */
function timeTicks(span: number) {
  const step = [5, 10, 15, 30, 60, 120, 300, 600].map((s) => s * 1000).find((s) => span / s <= 6) ?? 1_200_000;
  // The last stretch stays unlabelled so the text never runs past the axis.
  return Array.from({ length: Math.ceil((span * 0.95) / step) }, (_, i) => i * step);
}
