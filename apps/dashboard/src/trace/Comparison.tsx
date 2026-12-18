import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LaneLegend } from "@/live/Lanes";
import { agentName, formatCost, formatDuration, formatPercent } from "@/live/format";
import { cn } from "@/lib/utils";
import { CompareTimelines } from "./CompareTimelines";
import { compareRuns, timelineView, type AgentSide, type BugCell, type MetricFormat, type MetricRow } from "./compare";
import type { RunPage } from "./load";
import { RunTag } from "./RunTag";

const runHref = (id: string, seq?: number) => `/ajot/${encodeURIComponent(id)}${seq === undefined ? "" : `?askel=${seq}`}`;

/** Two recorded runs side by side. A is the baseline, B the change. */
export function Comparison({ a, b }: { a: RunPage; b: RunPage }) {
  const c = compareRuns(a, b);
  const differing = c.settings.filter((s) => s.differs);

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <header className="space-y-3">
        <p className="text-sm">
          <a href="/ajot" className="font-medium text-primary underline underline-offset-4">
            Ajot
          </a>
          <span className="text-muted-foreground"> / Vertailu</span>
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-primary">Ajojen vertailu</h1>
            <p className="text-muted-foreground">A on lähtötaso, B muutos: muutos-sarake kertoo, mihin suuntaan B vei tuloksia.</p>
          </div>
          <a
            href={`/vertaa?a=${encodeURIComponent(b.id)}&b=${encodeURIComponent(a.id)}`}
            className="text-sm font-medium text-primary underline underline-offset-4"
          >
            Vaihda A ja B
          </a>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <RunCard run={a} tag="A" />
          <RunCard run={b} tag="B" />
        </div>
      </header>

      <Section
        id="asetukset"
        title="Asetukset"
        note="Ero asetuksissa on kokeen muuttuja. Jos asetukset ovat samat, tulosten erot johtuvat mallin satunnaisuudesta."
      >
        <Card className="overflow-x-auto">
          <p className={cn("border-b border-border px-4 py-3 text-sm", differing.length ? "bg-warn/8" : "text-muted-foreground")}>
            {differing.length ? (
              <>
                <span className="font-semibold">Eroaa: </span>
                {differing.map((s, i) => (
                  <span key={s.key}>
                    {i > 0 && ", "}
                    {s.label.toLowerCase()}{" "}
                    <span className="font-semibold">
                      {s.a} → {s.b}
                    </span>
                  </span>
                ))}
              </>
            ) : (
              "Asetukset ovat samat."
            )}
          </p>
          <table className="w-full text-sm">
            <caption className="sr-only">Ajojen asetukset</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b border-border">
                <Th>Asetus</Th>
                <Th>
                  <RunTag tag="A" />
                </Th>
                <Th>
                  <RunTag tag="B" />
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {c.settings.map((s) => (
                <tr key={s.key} className={cn(s.differs && "bg-warn/8")}>
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    {s.label}
                    {s.differs && (
                      <Badge variant="warn" className="ml-2">
                        Eroaa
                      </Badge>
                    )}
                  </th>
                  <td className={cn("px-4 py-2", s.differs && "font-semibold")}>{s.a}</td>
                  <td className={cn("px-4 py-2", s.differs && "font-semibold")}>{s.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(c.bugSet.onlyA.length > 0 || c.bugSet.onlyB.length > 0) && (
            <p className="border-t border-border px-4 py-2 text-sm">
              {c.bugSet.onlyA.length > 0 && <BugList tag="A" bugs={c.bugSet.onlyA} />}
              {c.bugSet.onlyB.length > 0 && <BugList tag="B" bugs={c.bugSet.onlyB} />}
            </p>
          )}
        </Card>
      </Section>

      <Section
        id="tulokset"
        title="Tulokset"
        note="Recall, precision ja löydösten luokat tulevat eval-pisteytyksestä (score.json, judgments.json); muut luvut jäljestä."
      >
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Mittarit ja niiden muutos</caption>
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <Th>Mittari</Th>
                <Th right>
                  <RunTag tag="A" />
                </Th>
                <Th right>
                  <RunTag tag="B" />
                </Th>
                <Th right>Muutos (B − A)</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {c.metrics.map((m) => (
                <tr key={m.key}>
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    {m.label}
                  </th>
                  <Td>{m.a === undefined ? "–" : format(m.format, m.a)}</Td>
                  <Td>{m.b === undefined ? "–" : format(m.format, m.b)}</Td>
                  <Td>
                    <Delta row={m} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </Section>

      <Section id="bugit" title="Istutetut bugit" note="Kumpi ajo löysi minkäkin bugin. Linkki avaa askeleen, jolla agentti tallensi löydöksen.">
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Istutetut bugit ajoittain</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b border-border">
                <Th>Bugi</Th>
                <Th>
                  <RunTag tag="A" />
                </Th>
                <Th>
                  <RunTag tag="B" />
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {c.bugs.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-muted-foreground">
                    Kummassakaan ajossa ei ollut tiedossa olevia bugeja päällä.
                  </td>
                </tr>
              )}
              {c.bugs.map((row) => (
                <tr key={row.bug} className="align-top">
                  <th scope="row" className="max-w-md px-4 py-2 text-left font-normal">
                    <code className="font-mono text-xs font-semibold">{row.bug}</code>
                    {row.symptom && <span className="block text-xs text-muted-foreground">{row.symptom}</span>}
                  </th>
                  <td className="px-4 py-2">
                    <BugCellView cell={row.a} runId={a.id} />
                  </td>
                  <td className="px-4 py-2">
                    <BugCellView cell={row.b} runId={b.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </Section>

      <Section id="kaytos" title="Käyttäytyminen" note="Miten agentit tekivät työnsä: mitä työkaluja ne käyttivät, kuinka paljon ja missä tahdissa.">
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="px-4 pt-3 text-left font-bold">Agentit</caption>
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <Th>Agentti</Th>
                <Th right>Kierrokset A / B</Th>
                <Th right>Kutsut A / B</Th>
                <Th right>Hinta A / B</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {c.agents.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="px-4 py-2 text-left font-semibold">
                    {agentName(r.id)}
                    <AgentEnd a={r.a} b={r.b} />
                  </th>
                  <Td>
                    <Pair a={r.a?.turns} b={r.b?.turns} />
                  </Td>
                  <Td>
                    <Pair a={r.a?.calls} b={r.b?.calls} />
                  </Td>
                  <Td>
                    <Pair a={r.a && formatCost(r.a.costUsd)} b={r.b && formatCost(r.b.costUsd)} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">– = agentti ei ollut mukana ajossa.</p>
        </Card>

        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="px-4 pt-3 text-left font-bold">Työkalujen käyttö</caption>
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <Th>Työkalu</Th>
                <Th right>
                  <RunTag tag="A" />
                </Th>
                <Th right>
                  <RunTag tag="B" />
                </Th>
                <Th right>Muutos</Th>
                <Th right>Virheet A / B</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {c.tools.map((t) => (
                <tr key={t.tool}>
                  <th scope="row" className="px-4 py-1.5 text-left font-normal">
                    <span className="flex items-center gap-2">
                      <span className={cn("size-2.5 shrink-0 rounded-sm", t.toolset === "browser" ? "bg-browser" : "bg-primary")} aria-hidden="true" />
                      <code className="font-mono text-xs">{t.tool}</code>
                    </span>
                  </th>
                  <Td className={t.a ? undefined : "text-muted-foreground"}>{t.a}</Td>
                  <Td className={t.b ? undefined : "text-muted-foreground"}>{t.b}</Td>
                  <Td className={t.delta ? "font-semibold" : "text-muted-foreground"}>{signed(t.delta, String)}</Td>
                  <Td className={t.aErrors || t.bErrors ? "text-bug" : "text-muted-foreground"}>
                    <Pair a={t.aErrors} b={t.bErrors} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div>
              <h3 className="font-bold">Aikajanat samalla asteikolla</h3>
              <p className="text-xs text-muted-foreground">Klikkaa merkkiä avataksesi askeleen ajon omalla sivulla.</p>
            </div>
            <LaneLegend />
          </div>
          <CompareTimelines
            spanMs={c.spanMs}
            runs={[
              { id: a.id, tag: "A", view: timelineView(a.view) },
              { id: b.id, tag: "B", view: timelineView(b.view) },
            ]}
          />
        </Card>
      </Section>
    </main>
  );
}

const runnerLabel: Record<string, string> = { "claude-code": "Claude Code -tilaus", api: "Claude API" };

function RunCard({ run, tag }: { run: RunPage; tag: "A" | "B" }) {
  return (
    <Card className="flex items-start gap-3 px-4 py-3">
      <RunTag tag={tag} className="mt-0.5" />
      <div className="min-w-0">
        <a href={runHref(run.id)} className="block truncate font-semibold text-primary underline underline-offset-4">
          {run.id}
        </a>
        <p className="text-sm text-muted-foreground">
          {new Date(run.header.startedAt).toLocaleString("fi-FI", { dateStyle: "short", timeStyle: "short" })} ·{" "}
          {runnerLabel[run.header.runner] ?? run.header.runner} · työkalukuvaukset {run.header.descriptionsVersion}
        </p>
        {run.source === "example" && <p className="text-sm font-semibold text-warn">Esimerkkidataa (keksitty ajo)</p>}
        {!run.score && !run.judged && <p className="text-sm text-muted-foreground">Ei eval-pisteytystä: vertailu perustuu pelkkään jälkeen.</p>}
      </div>
    </Card>
  );
}

function Section({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3">
      <div>
        <h2 id={`${id}-title`} className="text-xl font-bold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      {children}
    </section>
  );
}

function BugList({ tag, bugs }: { tag: "A" | "B"; bugs: string[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5 py-0.5">
      Vain ajossa <RunTag tag={tag} />:
      {bugs.map((bug) => (
        <code key={bug} className="font-mono text-xs">
          {bug}
        </code>
      ))}
    </span>
  );
}

function BugCellView({ cell, runId }: { cell: BugCell; runId: string }) {
  switch (cell.state) {
    case "off":
      return <Badge variant="neutral">Ei päällä</Badge>;
    case "unknown":
      return <Badge variant="neutral">Ei arvioitu</Badge>;
    case "missed":
      return <Badge variant="bug">Ei löytänyt</Badge>;
    case "found":
      return (
        <div className="space-y-1">
          <Badge variant="ok">Löysi</Badge>
          <ul className="space-y-0.5 text-xs">
            {cell.findings.map((f, i) => (
              <li key={f.id ?? i}>
                {f.seq === undefined ? (
                  <span>{f.title}</span>
                ) : (
                  <a href={runHref(runId, f.seq)} className="text-primary underline underline-offset-2">
                    {f.title}
                  </a>
                )}
                <span className="text-muted-foreground">
                  {" "}
                  · {agentName(f.agent)}
                  {f.duplicate && " · kaksoiskappale"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      );
  }
}

function AgentEnd({ a, b }: { a?: AgentSide | undefined; b?: AgentSide | undefined }) {
  // Worth a mention only when the agent ended differently in the two runs.
  if (!a || !b || a.status.label === b.status.label) return null;
  return (
    <span className="block text-xs font-normal text-muted-foreground">
      {a.status.label} → {b.status.label}
    </span>
  );
}

function Pair({ a, b }: { a?: string | number | undefined; b?: string | number | undefined }) {
  return (
    <span className="whitespace-nowrap">
      {a ?? "–"} <span className="text-muted-foreground">/</span> {b ?? "–"}
    </span>
  );
}

function format(kind: MetricFormat, n: number) {
  switch (kind) {
    case "percent":
      return formatPercent(n);
    case "cost":
      return formatCost(n);
    case "duration":
      return formatDuration(n);
    case "count":
      return String(n);
  }
}

/** "+3", "−0,012 $", "+13 %-yks.": a sign, then the size of the change. */
function signed(n: number, show: (abs: number) => string) {
  if (n === 0) return "±0";
  return `${n > 0 ? "+" : "−"}${show(Math.abs(n))}`;
}

function Delta({ row }: { row: MetricRow }) {
  if (row.delta === undefined) return <span className="text-muted-foreground">–</span>;
  const shown =
    row.format === "percent"
      ? signed(Math.round(row.delta * 100), (p) => `${p} %-yks.`)
      : signed(row.delta, (abs) => (row.format === "count" ? String(abs) : format(row.format, abs)));
  const tone = row.change === "better" ? "text-ok" : row.change === "worse" ? "text-bug" : "text-muted-foreground";
  const word = row.change === "better" ? "parempi" : row.change === "worse" ? "huonompi" : undefined;
  return (
    <span className={cn("font-semibold", tone)}>
      {shown}
      {word && <span className="sr-only"> ({word})</span>}
    </span>
  );
}

function Th({ children, right }: { children: ReactNode; right?: boolean }) {
  return <th className={cn("px-4 py-2 font-medium whitespace-nowrap", right ? "text-right" : "text-left")}>{children}</th>;
}

function Td({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <td className={cn("px-4 py-2 text-right tabular-nums", className)}>{children}</td>;
}
