import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { agentName, describeCall, formatCost, formatDuration } from "@/live/format";
import type { ToolCall } from "@/live/state";
import { durationOf, type RunSummary } from "./analyze";

/** Where the run's time and money went. */
export function Summary({ summary, onShowStep }: { summary: RunSummary; onShowStep: (key: string) => void }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card className="overflow-x-auto lg:col-span-2">
        <table className="w-full text-sm">
          <caption className="px-4 pt-3 text-left font-bold">Agentit</caption>
          <thead className="text-left text-muted-foreground">
            <tr className="border-b border-border">
              <Th>Agentti</Th>
              <Th>Lopetti</Th>
              <Th right>Kierrokset</Th>
              <Th right>Työkalukutsut</Th>
              <Th right>Virheet</Th>
              <Th right>Ajattelu (tokenia)</Th>
              <Th right>Aktiivinen</Th>
              <Th right>Hinta</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {summary.agents.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-2 font-semibold">{agentName(a.id)}</td>
                <td className="px-4 py-2">
                  <Badge variant={a.status.tone}>{a.status.label}</Badge>
                </td>
                <Td>{a.turns}</Td>
                <Td>{a.calls}</Td>
                <Td className={a.errors ? "font-semibold text-bug" : undefined}>{a.errors}</Td>
                <Td>{a.thinkingTokens ? a.thinkingTokens.toLocaleString("fi-FI") : "–"}</Td>
                <Td>{formatDuration(a.activeMs)}</Td>
                <Td>{formatCost(a.costUsd)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="px-4 pt-3 text-left font-bold">Työkalujen käyttö</caption>
          <thead className="text-left text-muted-foreground">
            <tr className="border-b border-border">
              <Th>Työkalu</Th>
              <Th right>Kutsuja</Th>
              <Th right>Virheitä</Th>
              <Th right>Aikaa yhteensä</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {summary.tools.map((t) => (
              <tr key={t.tool}>
                <td className="px-4 py-1.5">
                  <span className="flex items-center gap-2">
                    <span className={`size-2.5 shrink-0 rounded-sm ${t.toolset === "browser" ? "bg-browser" : "bg-primary"}`} aria-hidden="true" />
                    <code className="font-mono text-xs">{t.tool}</code>
                  </span>
                </td>
                <Td>{t.count}</Td>
                <Td className={t.errors ? "font-semibold text-bug" : undefined}>{t.errors}</Td>
                <Td>{formatDuration(t.totalMs)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="space-y-4">
        <StepList
          title="Hitaimmat askeleet"
          steps={summary.slowest}
          value={(c) => formatDuration(durationOf(c) ?? 0)}
          onShowStep={onShowStep}
          empty="Jäljessä ei ole kestoja."
        />
        <StepList
          title="Kalleimmat askeleet"
          note="Kierroksen hinta jaettuna sen kutsujen kesken."
          steps={summary.priciest}
          value={(c) => formatCost(c.costUsd ?? 0, 4)}
          onShowStep={onShowStep}
          empty="Jäljessä ei ole kierroskohtaisia hintoja."
        />
      </div>
    </div>
  );
}

function StepList({
  title,
  note,
  steps,
  value,
  onShowStep,
  empty,
}: {
  title: string;
  note?: string;
  steps: ToolCall[];
  value: (c: ToolCall) => string;
  onShowStep: (key: string) => void;
  empty: string;
}) {
  return (
    <Card>
      <div className="px-4 pt-3">
        <h3 className="font-bold">{title}</h3>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {steps.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ol className="py-1">
          {steps.map((c) => (
            <li key={c.key}>
              <button
                type="button"
                onClick={() => onShowStep(c.key)}
                className="grid w-full cursor-pointer grid-cols-[1fr_auto] gap-3 px-4 py-1.5 text-left text-sm hover:bg-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate">{describeCall(c)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {agentName(c.agent)} · <code className="font-mono">{c.tool}</code>
                    {c.result?.isError && <span className="font-semibold text-bug"> · virhe</span>}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{value(c)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Th({ children, right }: { children: string; right?: boolean }) {
  return <th className={`px-4 py-2 font-medium whitespace-nowrap ${right ? "text-right" : ""}`}>{children}</th>;
}

function Td({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <td className={`px-4 py-2 text-right tabular-nums ${className ?? ""}`}>{children}</td>;
}
