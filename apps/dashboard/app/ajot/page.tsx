import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatCost, formatPercent as percent } from "@/live/format";
import { listRuns, type RunSource } from "@/trace/load";

export const metadata: Metadata = { title: "BugHound – Ajot" };
export const dynamic = "force-dynamic";

const sourceLabel: Record<RunSource, string> = { eval: "Eval-ajo", agents: "pnpm agents", example: "Esimerkki" };

/** Saved runs that have a trace. */
export default function Runs() {
  const { runs, withoutTrace } = listRuns();
  return (
    <main className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-primary">Ajot</h1>
        <p className="text-muted-foreground">
          Tallennetut ajot, joilla on jälki (trace.jsonl). Avaa ajo nähdäksesi jokaisen agentin jokaisen askeleen, tai valitse kaksi ajoa ja vertaa niitä.
        </p>
      </header>
      {/* A plain GET form: the checked runs go to /vertaa as ?ajo=…&ajo=…. */}
      <form action="/vertaa" className="space-y-3">
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b border-border">
                <th className="w-10 py-2 pl-4 font-medium">
                  <span className="sr-only">Vertailuun</span>
                </th>
                <th className="px-4 py-2 font-medium">Ajo</th>
                <th className="px-4 py-2 font-medium">Aloitettu</th>
                <th className="px-4 py-2 font-medium">Malli</th>
                <th className="px-4 py-2 font-medium">Kuvaukset</th>
                <th className="px-4 py-2 text-right font-medium">Löydökset</th>
                <th className="px-4 py-2 text-right font-medium">Recall</th>
                <th className="px-4 py-2 text-right font-medium">Precision</th>
                <th className="px-4 py-2 text-right font-medium">Hinta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {runs.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-3 text-muted-foreground">
                    Yhdelläkään ajolla ei vielä ole jälkeä.
                  </td>
                </tr>
              )}
              {runs.map((r) => (
                <tr key={`${r.source}/${r.id}`} className="hover:bg-muted/50">
                  <td className="py-2 pl-4">
                    <input type="checkbox" name="ajo" value={r.id} aria-label={`Valitse ${r.id} vertailuun`} className="size-4 cursor-pointer accent-primary" />
                  </td>
                  <td className="px-4 py-2">
                    <a href={`/ajot/${encodeURIComponent(r.id)}`} className="font-semibold text-primary underline underline-offset-4">
                      {r.id}
                    </a>
                    <Badge variant={r.source === "example" ? "warn" : "neutral"} className="ml-2">
                      {sourceLabel[r.source]}
                    </Badge>
                  </td>
                  <td className="px-4 py-2 tabular-nums">{new Date(r.header.startedAt).toLocaleString("fi-FI", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td className="px-4 py-2">
                    {r.header.model} ({r.header.effort})
                  </td>
                  <td className="px-4 py-2">{r.header.descriptionsVersion}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.findings ?? "–"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{percent(r.recall)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{percent(r.precision)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.costUsd === undefined ? "–" : formatCost(r.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {runs.length > 1 && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Vertaa valittuja
            </button>
            <span className="text-sm text-muted-foreground">Valitse kaksi ajoa. Vanhempi on vertailun lähtötaso A.</span>
          </div>
        )}
      </form>
      {withoutTrace > 0 && (
        <p className="text-sm text-muted-foreground">{withoutTrace} vanhempaa ajoa puuttuu listalta: ne tehtiin ennen jäljen tallennusta.</p>
      )}
    </main>
  );
}
