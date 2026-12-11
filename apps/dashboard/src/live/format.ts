import type { StopReason } from "@bughound/agents";
import type { Severity } from "@bughound/findings-mcp";
import type { AgentState, ToolCall } from "./state";

export function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatCost(usd: number) {
  return `${usd.toLocaleString("fi-FI", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} $`;
}

export function agentName(id: string) {
  if (id === "planner") return "Suunnittelija";
  if (id === "reporter") return "Raportoija";
  return id.startsWith("tester-") ? `Testaaja: ${id.slice("tester-".length)}` : id;
}

const stopped: Record<StopReason, string> = {
  finished: "Valmis",
  max_turns: "Kierrosraja täyttyi",
  refusal: "Malli kieltäytyi",
  max_tokens: "Vastaus katkesi",
  budget: "Budjetti täyttyi",
};

export function agentStatus(agent: AgentState): { label: string; tone: "neutral" | "running" | "ok" | "warn" | "bug" } {
  switch (agent.status) {
    case "queued":
      return { label: "Jonossa", tone: "neutral" };
    case "running":
      return { label: agent.attempt > 1 ? `Yritys ${agent.attempt} käynnissä` : "Käynnissä", tone: "running" };
    case "retrying":
      return { label: "Odottaa uusintaa", tone: "warn" };
    case "done": {
      const reason = agent.reason ?? "finished";
      return { label: stopped[reason], tone: reason === "finished" ? "ok" : "warn" };
    }
    case "dead":
      return { label: "Epäonnistui", tone: "bug" };
  }
}

export const severityLabel: Record<Severity, string> = {
  critical: "Kriittinen",
  high: "Korkea",
  medium: "Keskitaso",
  low: "Matala",
};

/** The file a screenshot call writes, as far as its input tells. */
export function screenshotName(call: Pick<ToolCall, "input">) {
  const input = call.input as { filename?: unknown } | null;
  return typeof input?.filename === "string" ? input.filename : "nimetön kuva";
}

/** What a tool call does, in words. */
export function describeCall(call: Pick<ToolCall, "tool" | "input">) {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const str = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : "");
  const target = str("element") || str("target");
  switch (call.tool) {
    case "browser_navigate":
      return `Avasi osoitteen ${str("url")}`;
    case "browser_click":
      return `Klikkasi: ${target}`;
    case "browser_type":
      return `Kirjoitti kenttään ${target}: ”${str("text")}”`;
    case "browser_select_option":
      return `Valitsi kentässä ${target}`;
    case "browser_snapshot":
      return "Luki sivun sisällön";
    case "browser_take_screenshot":
      return "Otti kuvakaappauksen";
    case "create_finding":
      return `Raportoi bugin: ${str("title")}`;
    case "list_findings":
      return "Tarkisti jo raportoidut bugit";
    case "save_test_plan":
      return "Tallensi testisuunnitelman";
    case "get_test_plan":
      return "Haki testisuunnitelman";
    case "save_report":
      return "Tallensi loppuraportin";
    default:
      return "Käytti työkalua";
  }
}
