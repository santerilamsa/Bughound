import { LiveRun } from "@/live/LiveRun";
import { mockRun } from "@/live/mock-run";

export default function Home() {
  return <LiveRun run={mockRun} />;
}
