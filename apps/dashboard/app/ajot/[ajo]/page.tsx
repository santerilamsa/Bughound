import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadRun } from "@/trace/load";
import { TraceViewer } from "@/trace/TraceViewer";

// Traces are read from disk on every request: new runs appear without a rebuild.
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ ajo: string }>;
  searchParams: Promise<{ askel?: string | string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ajo } = await params;
  return { title: `BugHound – ${decodeURIComponent(ajo)}` };
}

export default async function RunPage({ params, searchParams }: Props) {
  const { ajo } = await params;
  const { askel } = await searchParams;
  const run = loadRun(decodeURIComponent(ajo));
  if (!run) notFound();
  // ?askel=<seq> opens that step.
  const seq = Number(Array.isArray(askel) ? askel[0] : askel);
  const initial = Number.isInteger(seq) ? (run.view.calls.find((c) => c.seq === seq)?.key ?? null) : null;
  return <TraceViewer run={run} initialStep={initial} />;
}
