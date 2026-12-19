import { createRunStream, resumeAfter } from "@/live/stream";
import { runDir } from "@/trace/load";

export const dynamic = "force-dynamic";

/** Server-Sent Events: the run's trace lines as the recorder writes them. */
export async function GET(request: Request, { params }: { params: Promise<{ ajo: string }> }) {
  const { ajo } = await params;
  const run = runDir(decodeURIComponent(ajo));
  if (!run) return new Response("Ei löytynyt", { status: 404 });
  const stream = createRunStream({ dir: run.dir, after: resumeAfter(request), signal: request.signal });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
