import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { Comparison } from "@/trace/Comparison";
import { listRuns, loadRun, type RunListItem } from "@/trace/load";

export const metadata: Metadata = { title: "BugHound – Vertailu" };
export const dynamic = "force-dynamic";

type Param = string | string[] | undefined;

interface Props {
  searchParams: Promise<{ a?: Param; b?: Param; ajo?: Param }>;
}

const first = (p: Param) => (Array.isArray(p) ? p[0] : p) || undefined;

/**
 * /vertaa?a=<run>&b=<run>. The run list's checkboxes send ?ajo=…&ajo=… instead:
 * then the older run is A, the baseline. Without two runs, a form to pick them.
 */
export default async function ComparePage({ searchParams }: Props) {
  const params = await searchParams;
  const { runs } = listRuns();
  let ids = [first(params.a), first(params.b)];
  const picked = [params.ajo ?? []].flat();
  if (!ids[0] && !ids[1] && picked.length) {
    const started = (id: string) => runs.find((r) => r.id === id)?.header.startedAt ?? "";
    ids = [...picked].sort((x, y) => started(x).localeCompare(started(y))).slice(0, 2);
  }

  const [idA, idB] = ids;
  const a = idA ? loadRun(idA) : undefined;
  const b = idB ? loadRun(idB) : undefined;
  if (a && b && a.id !== b.id) return <Comparison a={a} b={b} />;

  const problem =
    picked.length === 1 || (idA && !idB) || (!idA && idB)
      ? "Valitse kaksi ajoa."
      : (idA && !a) || (idB && !b)
        ? `Ajoa ${idA && !a ? idA : idB} ei löydy, tai siltä puuttuu jälki.`
        : idA && idA === idB
          ? "Valitse kaksi eri ajoa."
          : undefined;
  return <Picker runs={runs} a={a?.id ?? idA} b={b?.id ?? idB} problem={problem} />;
}

function Picker({ runs, a, b, problem }: { runs: RunListItem[]; a?: string | undefined; b?: string | undefined; problem?: string | undefined }) {
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <header>
        <p className="text-sm">
          <a href="/ajot" className="font-medium text-primary underline underline-offset-4">
            Ajot
          </a>
          <span className="text-muted-foreground"> / Vertailu</span>
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-primary">Ajojen vertailu</h1>
        <p className="text-muted-foreground">Valitse kaksi ajoa. A on lähtötaso, B muutos (esim. työkalukuvaukset v1 → v2).</p>
      </header>
      {problem && (
        <p role="alert" className="rounded-md border border-warn/40 bg-warn/8 px-4 py-2 text-sm font-medium text-warn">
          {problem}
        </p>
      )}
      <Card className="p-4">
        <form action="/vertaa" className="grid gap-4 sm:grid-cols-2">
          <RunSelect name="a" label="Ajo A (lähtötaso)" runs={runs} value={a} />
          <RunSelect name="b" label="Ajo B (muutos)" runs={runs} value={b} />
          <div className="sm:col-span-2">
            <button type="submit" className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Vertaa
            </button>
          </div>
        </form>
      </Card>
    </main>
  );
}

function RunSelect({ name, label, runs, value }: { name: string; label: string; runs: RunListItem[]; value?: string | undefined }) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <select name={name} defaultValue={value ?? ""} required className="rounded-md border border-border bg-card px-2 py-1.5 font-normal">
        <option value="" disabled>
          Valitse ajo
        </option>
        {runs.map((r) => (
          <option key={r.id} value={r.id}>
            {r.id} · kuvaukset {r.header.descriptionsVersion}
          </option>
        ))}
      </select>
    </label>
  );
}
