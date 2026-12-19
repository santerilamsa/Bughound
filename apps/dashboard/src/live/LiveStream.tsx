"use client";

import type { TraceHeader, TraceLine } from "@bughound/orchestrator";
import { useEffect, useState } from "react";
import { RunScreen } from "./LiveRun";

type Status = "connecting" | "live" | "reconnecting" | "ended" | "failed";

interface StreamState {
  header?: TraceHeader;
  lines: TraceLine[];
  status: Status;
  error?: string;
}

/** How often new lines reach React: a burst of lines becomes one render. */
const FLUSH_MS = 150;

/**
 * Listens to the run's Server-Sent Events. On a dropped connection EventSource
 * reconnects by itself and sends the last seq as Last-Event-ID, so the server
 * continues from there; a line seen already is still dropped here, in case.
 */
export function useRunStream(runId: string): StreamState {
  const [state, setState] = useState<StreamState>({ lines: [], status: "connecting" });

  useEffect(() => {
    const source = new EventSource(`/live/${encodeURIComponent(runId)}/tapahtumat`);
    const lines: TraceLine[] = [];
    let lastSeq = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      setState((s) => ({ ...s, lines: lines.slice() }));
    };

    source.addEventListener("open", () => setState((s) => ({ ...s, status: "live" })));
    source.addEventListener("header", (e) => {
      const header = JSON.parse((e as MessageEvent<string>).data) as TraceHeader;
      setState((s) => ({ ...s, header }));
    });
    source.addEventListener("message", (e) => {
      const line = JSON.parse(e.data as string) as TraceLine;
      if (line.seq <= lastSeq) return;
      lastSeq = line.seq;
      lines.push(line);
      timer ??= setTimeout(flush, FLUSH_MS);
    });
    // The server closes the stream after these; without close() EventSource would reconnect.
    source.addEventListener("end", () => {
      source.close();
      clearTimeout(timer);
      setState((s) => ({ ...s, lines: lines.slice(), status: "ended" }));
    });
    source.addEventListener("failure", (e) => {
      source.close();
      const { message } = JSON.parse((e as MessageEvent<string>).data) as { message: string };
      setState((s) => ({ ...s, status: "failed", error: message }));
    });
    source.addEventListener("error", () => {
      if (source.readyState === EventSource.CLOSED) return;
      setState((s) => (s.status === "ended" ? s : { ...s, status: "reconnecting" }));
    });

    return () => {
      source.close();
      clearTimeout(timer);
    };
  }, [runId]);

  return state;
}

export function LiveStream({ runId }: { runId: string }) {
  const { header, lines, status, error } = useRunStream(runId);
  const viewer = `/ajot/${encodeURIComponent(runId)}`;
  const about = header ? `Testattava sovellus ${header.url}, malli ${header.model} (${header.effort})` : "Yhdistetään ajoon…";

  return (
    <RunScreen
      events={lines}
      about={about}
      screenshotSrc={(path) => `${viewer}/kuvat/${path}`}
      notice={
        <p className="mt-1 text-sm font-semibold" role="status">
          {status === "ended" ? (
            <span>
              Ajo on valmis.{" "}
              <a href={viewer} className="text-primary underline underline-offset-4">
                Avaa ajo katselimessa
              </a>
            </span>
          ) : status === "failed" ? (
            <span className="text-bug">Ajon lukeminen epäonnistui: {error}</span>
          ) : status === "reconnecting" ? (
            <span className="text-warn">Yhteys katkesi, yhdistetään uudelleen…</span>
          ) : (
            <span className="inline-flex items-center gap-2 text-browser">
              <span className="size-2 animate-pulse rounded-full bg-browser" aria-hidden="true" />
              {status === "live" ? `Käynnissä: ${runId}` : "Yhdistetään…"}
            </span>
          )}
        </p>
      }
    />
  );
}
