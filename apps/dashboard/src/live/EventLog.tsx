"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { agentName, describeCall, formatTime, screenshotName, thinkingLabel } from "./format";
import { ScreenshotSlot } from "./ScreenshotSlot";
import type { LogItem, ToolCall } from "./state";

export interface StepSelection {
  selected: string | null;
  onSelect: (callKey: string) => void;
}

/**
 * Every tool call, message and queue event, oldest first. Live, it follows new
 * events; for a saved run (`select` given) calls are buttons that open the step,
 * and the selected one is kept in view.
 */
export function EventLog({
  items,
  select,
  className,
  screenshotSrc,
}: {
  items: LogItem[];
  select?: StepSelection;
  className?: string;
  /** Shows a call's saved screenshots, fetched from this address; the events carry only their paths. */
  screenshotSrc?: (path: string) => string;
}) {
  const box = useRef<HTMLOListElement>(null);
  // Follow new events, unless the reader has scrolled up to look at older ones.
  const follow = useRef(!select);
  // Where we last scrolled to: the scroll event comes a frame later, maybe after
  // more lines, so only a move up from here is the reader's own.
  const scrolledTo = useRef(0);

  useEffect(() => {
    if (follow.current && box.current) {
      box.current.scrollTop = box.current.scrollHeight;
      scrolledTo.current = box.current.scrollTop;
    }
  }, [items]);

  useEffect(() => {
    if (!select?.selected || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-call="${CSS.escape(select.selected)}"]`);
    if (!el) return;
    // Scroll the list only, never the page.
    const list = box.current;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: top - list.clientHeight / 3 });
    }
  }, [select?.selected]);

  return (
    <ol
      ref={box}
      // Focusable so the keyboard can scroll it.
      tabIndex={0}
      aria-label="Tapahtumat aikajärjestyksessä"
      onScroll={(e) => {
        const el = e.currentTarget;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) follow.current = true;
        else if (el.scrollTop < scrolledTo.current - 4) follow.current = false;
        scrolledTo.current = el.scrollTop;
      }}
      className={cn("h-[34rem] overflow-y-auto py-2", className)}
    >
      {items.length === 0 && <li className="px-4 py-2 text-muted-foreground">Ei vielä tapahtumia.</li>}
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[2.5rem_1fr] gap-3 px-4 py-1.5">
          <time className="text-sm tabular-nums text-muted-foreground">{formatTime(item.at)}</time>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted-foreground">{agentName(item.agent)}</p>
            <Entry item={item} select={select} screenshotSrc={screenshotSrc} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Entry({ item, select, screenshotSrc }: { item: LogItem; select: StepSelection | undefined; screenshotSrc: ((path: string) => string) | undefined }) {
  if (item.kind === "text") return <p className="max-w-prose whitespace-pre-wrap">{item.text}</p>;
  if (item.kind === "thinking") {
    return <p className="text-sm italic text-muted-foreground">{item.text ? item.text : thinkingLabel(1, item.tokens ?? 0)}</p>;
  }
  if (item.kind === "call") {
    if (!select) return <Call call={item.call} screenshotSrc={screenshotSrc} />;
    const active = select.selected === item.call.key;
    return (
      <button
        type="button"
        data-call={item.call.key}
        aria-pressed={active}
        onClick={() => select.onSelect(item.call.key)}
        className={cn(
          "-mx-1 block w-full cursor-pointer rounded-md px-1 py-0.5 text-left hover:bg-muted",
          active && "bg-browser/12 ring-2 ring-browser hover:bg-browser/12",
        )}
      >
        <Call call={item.call} />
      </button>
    );
  }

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

function Call({ call, screenshotSrc }: { call: ToolCall; screenshotSrc?: ((path: string) => string) | undefined }) {
  const failed = call.result?.isError;
  return (
    <div className={cn("border-l-4 pl-2", call.toolset === "browser" ? "border-browser" : "border-primary", failed && "border-bug")}>
      <p className="break-words">{describeCall(call)}</p>
      <p className="text-sm text-muted-foreground">
        <code className="font-mono text-xs">{call.tool}</code>
        {call.result?.screenshots && <span className="ml-2 font-semibold text-browser">+ kuva</span>}
        {call.interrupted && <span className="ml-2 font-semibold text-bug">Keskeytyi</span>}
        {!call.result && !call.interrupted && <span className="ml-2">Odottaa vastausta…</span>}
        {failed && <span className="ml-2 font-semibold text-bug">Virhe: {call.result?.text}</span>}
      </p>
      {call.tool === "browser_take_screenshot" && call.result && !failed && !call.result.screenshots && (
        <ScreenshotSlot name={screenshotName(call)} className="mt-1 w-48" />
      )}
      {screenshotSrc &&
        call.result?.screenshots?.map((path) => (
          <a key={path} href={screenshotSrc(path)} target="_blank" rel="noreferrer" className="mt-1 block w-48 overflow-hidden rounded-md border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element -- a run's file, served as is */}
            <img src={screenshotSrc(path)} alt={`Kuvakaappaus: ${describeCall(call)}`} loading="lazy" className="w-full" />
          </a>
        ))}
    </div>
  );
}
