import type { Metadata } from "next";
import { LiveRun } from "@/live/LiveRun";
import { mockRun } from "@/live/mock-run";

export const metadata: Metadata = { title: "BugHound – Live-ajo" };

export default function Home() {
  return <LiveRun run={mockRun} />;
}
