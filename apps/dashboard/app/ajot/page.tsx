import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatCost } from "@/live/format";
import { listRuns, type RunSource } from "@/trace/load";

export const metadata: Metadata = { title: "BugHound – Ajot" };
export const dynamic = "force-dynamic";

const sourceLabel: Record<RunSource, string> = { eval: "Eval-ajo", agents: "pnpm agents", example: "Esimerkki" };
const percent = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${Math.round(n * 100)} %`);

/** Saved runs that have a trace. */
export default function Runs() {
  const { runs, withoutTrace } = listRuns();
  return (
    <main className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-primary">Ajot</h1>
        <p className="text-muted-foreground">Tallennetut ajot, joilla on jälki (trace.jsonl). Avaa ajo nähdäksesi jokaisen agentin jokaisen askeleen.</p>
      </header>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-4 py-2 font-medium">Ajo</th>
              <th className="px-4 py-2 font-medium">Aloitettu</th>
              <th className="px-4 py-2 font-medium">Malli</th>
              <th className="px-4 py-2 text-right font-medium">Löydökset</th>
              <th className="px-4 py-2 text-right font-medium">Recall</th>
              <th className="px-4 py-2 text-right font-medium">Precision</th>
              <th className="px-4 py-2 text-right font-medium">Hinta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {runs.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-3 text-muted-foreground">
                  Yhdelläkään ajolla ei vielä ole jälkeä.
                </td>
              </tr>
            )}
            {runs.map((r) => (
              <tr key={`${r.source}/${r.id}`} className="hover:bg-muted/50">
                <td className="px-4 py-2">
                  <a href={`/ajot/${encodeURIComponent(r.id)}`} className="font-semibold text-primary underline underline-offset-4">
                    {r.id}
                  </a>
                  <Badge variant={r.source === "example" ? "warn" : "neutral"} className="ml-2">
                    {sourceLabel[r.source]}
                  </Badge>
                </td>
                <td className="px-4 py-2 tabular-nums">
                  {new Date(r.header.startedAt).toLocaleString("fi-FI", { dateStyle: "short", timeStyle: "short" })}
                </td>
                <td className="px-4 py-2">
                  {r.header.model} ({r.header.effort})
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{r.findings ?? "–"}</td>
                <td className="px-4 py-2 text-right tabular-nums">{percent(r.recall)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{percent(r.precision)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{r.costUsd === undefined ? "–" : formatCost(r.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {withoutTrace > 0 && (
        <p className="text-sm text-muted-foreground">
          {withoutTrace} vanhempaa ajoa puuttuu listalta: ne tehtiin ennen jäljen tallennusta.
        </p>
      )}
    </main>
  );
}
