"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { agentName, describeCall, formatTime, screenshotName } from "./format";
import { ScreenshotSlot } from "./ScreenshotSlot";
import type { LogItem, ToolCall } from "./state";

/** Every tool call, message and queue event, oldest first. */
export function EventLog({ items }: { items: LogItem[] }) {
  const box = useRef<HTMLOListElement>(null);
  // Follow new events, unless the reader has scrolled up to look at older ones.
  const follow = useRef(true);

  useEffect(() => {
    if (follow.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [items]);

  return (
    <ol
      ref={box}
      // Focusable so the keyboard can scroll it.
      tabIndex={0}
      aria-label="Tapahtumat aikajärjestyksessä"
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
      className="h-[34rem] overflow-y-auto py-2"
    >
      {items.length === 0 && <li className="px-4 py-2 text-muted-foreground">Ei vielä tapahtumia.</li>}
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[2.5rem_1fr] gap-3 px-4 py-1.5">
          <time className="text-sm tabular-nums text-muted-foreground">{formatTime(item.at)}</time>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted-foreground">{agentName(item.agent)}</p>
            <Entry item={item} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Entry({ item }: { item: LogItem }) {
  if (item.kind === "text") return <p className="max-w-prose">{item.text}</p>;
  if (item.kind === "call") return <Call call={item.call} />;

  const { event } = item;
  if (event.type === "job_failed") {
    return (
      <p className="font-semibold text-bug">
        Yritys {event.attempt} kaatui: {event.error} {event.willRetry ? "Yritetään uudelleen." : "Ei enää uusia yrityksiä."}
      </p>
    );
  }
  if (event.type === "job_started") return <p>{event.attempt > 1 ? `Aloitti yrityksen ${event.attempt}` : "Aloitti"}</p>;
  return <p>Lopetti</p>;
}

function Call({ call }: { call: ToolCall }) {
  const failed = call.result?.isError;
  return (
    <div className={cn("border-l-4 pl-2", call.toolset === "browser" ? "border-browser" : "border-primary", failed && "border-bug")}>
      <p className="break-words">{describeCall(call)}</p>
      <p className="text-sm text-muted-foreground">
        <code className="font-mono text-xs">{call.tool}</code>
        {call.interrupted && <span className="ml-2 font-semibold text-bug">Keskeytyi</span>}
        {!call.result && !call.interrupted && <span className="ml-2">Odottaa vastausta…</span>}
        {failed && <span className="ml-2 font-semibold text-bug">Virhe: {call.result?.text}</span>}
      </p>
      {call.tool === "browser_take_screenshot" && call.result && !failed && (
        <ScreenshotSlot name={screenshotName(call)} className="mt-1 w-48" />
      )}
    </div>
  );
}
