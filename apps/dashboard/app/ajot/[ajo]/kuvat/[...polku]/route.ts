import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { runDir } from "@/trace/load";

const types: Record<string, string> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

/** A screenshot saved next to a run's trace (screenshots/<seq>.png). */
export async function GET(_request: Request, { params }: { params: Promise<{ ajo: string; polku: string[] }> }) {
  const { ajo, polku } = await params;
  const run = runDir(ajo);
  const [folder, name, ...rest] = polku;
  const ext = /^[\w-]+\.(\w+)$/.exec(name ?? "")?.[1];
  if (!run || folder !== "screenshots" || rest.length || !ext || !types[ext]) return new Response("Ei löytynyt", { status: 404 });
  try {
    const body = await readFile(join(run.dir, folder, name!));
    return new Response(body, { headers: { "content-type": types[ext], "cache-control": "private, max-age=3600" } });
  } catch {
    return new Response("Ei löytynyt", { status: 404 });
  }
}
