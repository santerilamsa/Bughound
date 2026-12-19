import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveStream } from "@/live/LiveStream";
import { runDir } from "@/trace/load";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ ajo: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ajo } = await params;
  return { title: `BugHound – Live-ajo ${decodeURIComponent(ajo)}` };
}

export default async function LiveRunPage({ params }: Props) {
  const { ajo } = await params;
  const id = decodeURIComponent(ajo);
  if (!runDir(id)) notFound();
  return <LiveStream runId={id} />;
}
