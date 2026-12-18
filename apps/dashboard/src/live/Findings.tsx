import type { Severity } from "@bughound/findings-mcp";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { agentName, formatTime, severityLabel } from "./format";
import { ScreenshotSlot } from "./ScreenshotSlot";
import type { Finding } from "./state";

export const severityVariant: Record<Severity, BadgeVariant> = { critical: "critical", high: "bug", medium: "warn", low: "neutral" };

/** One card per saved finding, newest first so a new one is seen without scrolling. */
export function Findings({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) {
    return (
      <Card className="border-dashed p-4 text-muted-foreground">
        Ei vielä löydöksiä. Kortti ilmestyy tähän, kun agentti tallentaa bugin.
      </Card>
    );
  }
  return (
    <ul className="space-y-3">
      {[...findings].reverse().map((f) => (
        <li key={f.key}>
          <Card className="border-l-4 border-l-bug p-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-bold leading-snug">{f.title}</h3>
              <Badge variant={severityVariant[f.severity]}>{severityLabel[f.severity]}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {agentName(f.agent)} kohdassa {formatTime(f.at)}
            </p>
            <p className="mt-1 break-all font-mono text-xs">{f.url}</p>
            {f.screenshot && <ScreenshotSlot name={f.screenshot} className="mt-3 max-w-xs" />}
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="font-semibold">Odotettu</dt>
              <dd>{f.expected}</dd>
              <dt className="font-semibold">Toteutunut</dt>
              <dd>{f.actual}</dd>
            </dl>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium text-primary">Toistovaiheet</summary>
              <ol className="mt-1 list-decimal pl-5">
                {f.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </details>
          </Card>
        </li>
      ))}
    </ul>
  );
}
