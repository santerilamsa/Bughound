import type { StopReason } from "@bughound/agents";
import type { Severity } from "@bughound/findings-mcp";
import type { AgentState, ToolCall } from "./state";

export function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** A step costs fractions of a cent: give it `digits` 4. */
export function formatCost(usd: number, digits = 3) {
  return `${usd.toLocaleString("fi-FI", { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
}

/** Recall and precision: "88 %", or "–" when the eval has none. */
export function formatPercent(n: number | null | undefined) {
  return n === null || n === undefined ? "–" : `${Math.round(n * 100)} %`;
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

const PREVIEW_LENGTH = 60;

/**
 * A one-line glimpse of code an agent ran: whitespace collapsed, the
 * `async (page) => {` / `() =>` wrapper dropped, cut at `max` characters.
 */
export function codePreview(code: string, max = PREVIEW_LENGTH) {
  let body = code.replace(/\s+/g, " ").trim();
  const wrapper = /^(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>\s*/.exec(body);
  if (wrapper) {
    body = body.slice(wrapper[0].length);
    if (body.startsWith("{") && body.endsWith("}")) body = body.slice(1, -1).trim();
    else if (body.startsWith("(") && body.endsWith(")")) body = body.slice(1, -1).trim();
  }
  return body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body;
}

/** Field names of a `browser_fill_form` call: "Nimi, Sähköposti". */
function formFields(fields: unknown) {
  if (!Array.isArray(fields)) return [];
  return fields
    .map((f) => (f && typeof f === "object" && typeof (f as { name?: unknown }).name === "string" ? (f as { name: string }).name : ""))
    .filter(Boolean);
}

/** What a tool call does, in words. */
export function describeCall(call: Pick<ToolCall, "tool" | "input">) {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const str = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : "");
  const target = str("element") || str("target");
  const withCode = (label: string, code: string) => (code ? `${label}: ${codePreview(code)}` : label);
  switch (call.tool) {
    case "browser_navigate":
      return `Avasi osoitteen ${str("url")}`;
    case "browser_navigate_back":
      return "Palasi edelliselle sivulle";
    case "browser_fill_form": {
      const names = formFields(input.fields);
      if (names.length === 0) return "Täytti lomakkeen";
      return names.length === 1 ? `Täytti kentän ${names[0]}` : `Täytti lomakkeen: ${names.join(", ")}`;
    }
    case "browser_find":
      return `Etsi sivulta tekstiä ”${str("text")}”`;
    case "browser_press_key":
      return `Painoi näppäintä ${str("key")}`;
    case "browser_hover":
      return `Vei hiiren kohteen ${target} päälle`;
    case "browser_wait_for":
      return str("text") ? `Odotti tekstiä ”${str("text")}”` : "Odotti sivua";
    case "browser_evaluate":
      return withCode("Ajoi JavaScriptiä sivulla", str("function"));
    case "browser_run_code_unsafe":
      return withCode("Ajoi Playwright-koodia", str("code"));
    case "browser_network_requests":
      return "Tarkisti sivun verkkopyynnöt";
    case "browser_console_messages":
      return "Luki selaimen konsolin";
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

/** "Mietti (noin 270 tokenia)": the model's thinking is hidden, only its size is known. */
export function thinkingLabel(blocks: number, tokens: number) {
  const size = tokens ? ` (noin ${tokens.toLocaleString("fi-FI")} tokenia)` : "";
  return blocks > 1 ? `Mietti ${blocks} kertaa${size}` : `Mietti${size}`;
}

export function formatDuration(ms: number) {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toLocaleString("fi-FI", { maximumFractionDigits: 1 })} s`;
  return formatTime(ms);
}
