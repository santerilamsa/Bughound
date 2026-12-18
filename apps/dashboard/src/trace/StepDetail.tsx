import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { agentName, describeCall, formatCost, formatDuration, formatTime, thinkingLabel } from "@/live/format";
import type { ToolCall } from "@/live/state";
import type { LinkedFinding } from "./analyze";
import { VerdictBadge } from "./FindingList";

/** Results longer than this start folded. */
const FOLD_AT = 600;

/** Everything about one tool call: why the agent made it, what it sent, what came back. */
export function StepDetail({
  call,
  finding,
  screenshotSrc,
  onShowFinding,
}: {
  call: ToolCall | undefined;
  /** The finding this call saved, if it is a create_finding. */
  finding: LinkedFinding | undefined;
  screenshotSrc: (path: string) => string;
  onShowFinding: (finding: LinkedFinding) => void;
}) {
  if (!call) {
    return (
      <p className="p-4 text-muted-foreground">
        Valitse askel aikajanalta, tapahtumista, löydöksistä tai yhteenvedosta. Näet, mitä agentti kirjoitti ennen kutsua, mitä se lähetti ja mitä
        työkalu vastasi.
      </p>
    );
  }

  const { result, lead } = call;
  const duration = call.endAt === undefined ? undefined : call.endAt - call.at;
  const status = call.interrupted
    ? { label: "Keskeytyi", variant: "bug" as const }
    : !result
      ? { label: "Ei vastausta", variant: "warn" as const }
      : result.isError
        ? { label: "Virhe", variant: "bug" as const }
        : { label: "Onnistui", variant: "ok" as const };

  return (
    <article className="space-y-4 p-4" aria-labelledby="step-title">
      <header>
        <p className="text-sm text-muted-foreground">
          {agentName(call.agent)} · {formatTime(call.at)}
          {call.seq !== undefined && <> · rivi {call.seq}</>}
          {call.attempt > 1 && <> · yritys {call.attempt}</>}
        </p>
        <h3 id="step-title" className="mt-0.5 text-lg font-bold leading-snug break-words">
          {describeCall(call)}
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <code className="font-mono text-sm">{call.tool}</code>
          <Badge variant={call.toolset === "browser" ? "running" : "neutral"}>{call.toolset === "browser" ? "Selain" : "Löydösten palvelin"}</Badge>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </header>

      <dl className="grid grid-cols-3 gap-3 rounded-md bg-muted/60 p-3">
        <Fact label="Kesto" value={duration === undefined ? "–" : formatDuration(duration)} />
        <Fact label={call.turn ? `Hinta, kierros ${call.turn}` : "Hinta"} value={call.costUsd === undefined ? "–" : formatCost(call.costUsd, 4)} />
        <Fact label="Ajankohta" value={formatTime(call.at)} />
      </dl>

      {finding && (
        <section className="rounded-md border border-border bg-muted/40 p-3">
          <h4 className="text-sm font-bold">Tästä askeleesta tuli löydös{finding.id !== undefined && ` #${finding.id}`}</h4>
          <p className="mt-0.5">{finding.title}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {finding.verdict && <VerdictBadge verdict={finding.verdict} />}
            <button type="button" className="cursor-pointer text-sm font-medium text-primary underline underline-offset-4" onClick={() => onShowFinding(finding)}>
              Näytä löydös
            </button>
          </div>
        </section>
      )}

      <Section title="Ennen kutsua">
        {lead.texts.length === 0 && lead.thinking === 0 && <p className="text-sm text-muted-foreground">Agentti ei kirjoittanut mitään ennen tätä kutsua.</p>}
        {lead.thinking > 0 && (
          <p className="text-sm italic text-muted-foreground">
            {thinkingLabel(lead.thinking, lead.thinkingTokens)}
            {lead.thinkingTexts.length === 0 && ". Mallin ajatukset eivät näy, vain niiden koko."}
          </p>
        )}
        {lead.thinkingTexts.map((t, i) => (
          <p key={`t${i}`} className="border-l-2 border-border pl-3 text-sm italic whitespace-pre-wrap text-muted-foreground">
            {t}
          </p>
        ))}
        {lead.texts.map((t, i) => (
          <blockquote key={i} className="border-l-4 border-primary/40 pl-3 whitespace-pre-wrap">
            {t}
          </blockquote>
        ))}
      </Section>

      <Section title="Parametrit">
        <Code>{JSON.stringify(call.input, null, 2)}</Code>
      </Section>

      <Section title="Tulos">
        {!result ? (
          <p className="text-sm text-muted-foreground">{call.interrupted ? "Agentti kaatui ennen kuin vastaus tuli." : "Vastausta ei tallentunut."}</p>
        ) : (
          <>
            {result.textLength !== undefined && (
              <p className="mb-1 text-sm text-warn">
                Teksti on lyhennetty: tallessa {result.text.length.toLocaleString("fi-FI")} / {result.textLength.toLocaleString("fi-FI")} merkkiä.
              </p>
            )}
            {result.text.length > FOLD_AT ? (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary">
                  Näytä koko tulos ({result.text.length.toLocaleString("fi-FI")} merkkiä)
                </summary>
                <Code className={result.isError ? "border-bug/40" : undefined}>{result.text}</Code>
              </details>
            ) : (
              <Code className={result.isError ? "border-bug/40 text-bug" : undefined}>{result.text || "(tyhjä)"}</Code>
            )}
          </>
        )}
      </Section>

      {result?.screenshots?.map((path) => (
        <figure key={path}>
          <a href={screenshotSrc(path)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border border-border">
            {/* Saved by the trace recorder next to trace.jsonl. */}
            <img src={screenshotSrc(path)} alt={`Kuvakaappaus: ${describeCall(call)}`} className="w-full" />
          </a>
          <figcaption className="mt-1 font-mono text-xs text-muted-foreground">{path}</figcaption>
        </figure>
      ))}
    </article>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h4 className="text-sm font-bold text-muted-foreground">{title}</h4>
      {children}
    </section>
  );
}

function Code({ children, className }: { children: string; className?: string | undefined }) {
  return (
    <pre
      className={`mt-1 max-h-80 overflow-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-xs whitespace-pre-wrap break-words ${className ?? ""}`}
    >
      {children}
    </pre>
  );
}
