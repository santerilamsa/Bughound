import { useState } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { severityVariant } from "@/live/Findings";
import { agentName, formatTime, severityLabel } from "@/live/format";
import { cn } from "@/lib/utils";
import type { LinkedFinding, Verdict } from "./analyze";

type Filter = "all" | Verdict["kind"];

const filters: { id: Filter; label: string }[] = [
  { id: "all", label: "Kaikki" },
  { id: "false_positive", label: "Väärät hälytykset" },
  { id: "duplicate", label: "Duplikaatit" },
  { id: "correct", label: "Oikeat" },
  { id: "unjudged", label: "Arvioimatta" },
];

export function verdictText(verdict: Verdict): { label: string; variant: BadgeVariant } {
  switch (verdict.kind) {
    case "correct":
      return { label: "Oikea löydös", variant: "ok" };
    case "duplicate":
      return { label: `Duplikaatti, sama kuin #${verdict.of}`, variant: "warn" };
    case "false_positive":
      return { label: "Väärä hälytys", variant: "bug" };
    case "unjudged":
      return { label: "Arvioimatta", variant: "neutral" };
  }
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { label, variant } = verdictText(verdict);
  return <Badge variant={variant}>{label}</Badge>;
}

/**
 * The run's findings with the eval's verdict on each, and a way to the step
 * that saved it: to see why an agent believed a false alarm.
 */
export function FindingList({
  findings,
  symptoms,
  judged,
  selectedStep,
  onShowStep,
}: {
  findings: LinkedFinding[];
  symptoms: Record<string, string>;
  judged: boolean;
  selectedStep: string | null;
  onShowStep: (key: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const count = (id: Filter) => (id === "all" ? findings.length : findings.filter((f) => f.verdict?.kind === id).length);
  const shown = filter === "all" ? findings : findings.filter((f) => f.verdict?.kind === filter);

  if (findings.length === 0) return <Card className="border-dashed p-4 text-muted-foreground">Ajo ei tallentanut löydöksiä.</Card>;

  return (
    <div className="space-y-3">
      {judged ? (
        <div role="group" aria-label="Näytä löydökset tuomion mukaan" className="flex flex-wrap gap-2">
          {filters
            .filter((f) => f.id === "all" || count(f.id) > 0)
            .map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "cursor-pointer rounded-full border border-border bg-card px-3 py-1 text-sm font-medium hover:bg-muted",
                  filter === f.id && "border-primary bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                {f.label} <span className="tabular-nums opacity-75">{count(f.id)}</span>
              </button>
            ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Ajolla ei ole tuomioita (judgments.json), joten löydöksiä ei ole merkitty oikeiksi tai vääriksi.</p>
      )}

      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((f, i) => {
          const verdict = f.verdict ? verdictText(f.verdict) : undefined;
          const bug = f.verdict && "bug" in f.verdict ? f.verdict.bug : undefined;
          const active = f.stepKey !== undefined && f.stepKey === selectedStep;
          return (
            <li key={f.id ?? `n${i}`} id={f.id === undefined ? undefined : `loydos-${f.id}`} className="scroll-mt-4">
              <Card
                className={cn(
                  "flex h-full flex-col border-l-4 p-4",
                  !f.verdict || f.verdict.kind === "unjudged" ? "border-l-border" : null,
                  f.verdict?.kind === "correct" && "border-l-ok",
                  f.verdict?.kind === "duplicate" && "border-l-warn",
                  f.verdict?.kind === "false_positive" && "border-l-bug",
                  active && "ring-2 ring-browser",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {f.id !== undefined && <span className="font-mono text-sm text-muted-foreground">#{f.id}</span>}
                  {verdict && <Badge variant={verdict.variant}>{verdict.label}</Badge>}
                  <Badge variant={severityVariant[f.severity]}>{severityLabel[f.severity]}</Badge>
                </div>
                <h3 className="mt-2 font-bold leading-snug">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {agentName(f.agent)}
                  {f.at !== undefined && ` kohdassa ${formatTime(f.at)}`}
                </p>
                {bug && (
                  <p className="mt-2 text-sm">
                    <code className="font-mono text-xs">{bug}</code>
                    {symptoms[bug] && <span className="text-muted-foreground"> – {symptoms[bug]}</span>}
                  </p>
                )}
                {f.reason && (
                  <p className="mt-2 text-sm">
                    <span className="font-semibold">Tuomarin perustelu:</span> {f.reason}
                  </p>
                )}
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer font-medium text-primary">Odotettu, toteutunut ja toistovaiheet</summary>
                  <p className="mt-1 break-all font-mono text-xs">{f.url}</p>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                    <dt className="font-semibold">Odotettu</dt>
                    <dd>{f.expected}</dd>
                    <dt className="font-semibold">Toteutunut</dt>
                    <dd>{f.actual}</dd>
                  </dl>
                  <ol className="mt-2 list-decimal pl-5">
                    {f.steps.map((step, j) => (
                      <li key={j}>{step}</li>
                    ))}
                  </ol>
                </details>
                <div className="mt-auto pt-3">
                  {f.stepKey ? (
                    <button
                      type="button"
                      onClick={() => onShowStep(f.stepKey!)}
                      className="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
                    >
                      Näytä askel, joka tallensi löydöksen
                    </button>
                  ) : (
                    <p className="text-sm text-muted-foreground">Tallentavaa askelta ei löytynyt jäljestä.</p>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
