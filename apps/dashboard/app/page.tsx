import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LiveRun } from "@/live/LiveRun";
import { mockRun } from "@/live/mock-run";
import { activeRun } from "@/trace/load";

export const metadata: Metadata = { title: "BugHound – Live-ajo" };

// Looks for a running run on every request.
export const dynamic = "force-dynamic";

export default function Home() {
  const running = activeRun();
  if (running) redirect(`/live/${encodeURIComponent(running)}`);
  return <LiveRun run={mockRun} />;
}
