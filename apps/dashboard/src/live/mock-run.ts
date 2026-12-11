import type { AgentEvent, Usage } from "@bughound/agents";
import type { Severity } from "@bughound/findings-mcp";
import type { QueueEvent } from "@bughound/orchestrator";
import type { Run, RunEvent } from "./types";

// An invented run for building the page: nothing here comes from a real agent.

const events: RunEvent[] = [];
let callId = 0;

const queue = (at: number, event: QueueEvent) => events.push({ at: at * 1000, source: "queue", event });
const agent = (at: number, event: AgentEvent) => events.push({ at: at * 1000, source: "agent", event });

const usage = (turns: number): Usage => ({
  inputTokens: turns * 900,
  outputTokens: turns * 350,
  cacheWriteTokens: turns * 4000,
  cacheReadTokens: turns * 18000,
  costUsd: turns * 0.00095,
});

function started(at: number, jobId: string, attempt = 1) {
  queue(at, { type: "job_started", jobId, attempt });
}

/** One model turn that calls one tool; times are in seconds from the run's start. */
function call(
  at: number,
  name: string,
  turn: number,
  tool: string,
  input: unknown,
  result: { took?: number; text?: string; isError?: boolean; images?: number } = {},
) {
  const id = `toolu_${++callId}`;
  const toolset = tool.startsWith("browser_") ? "browser" : "findings";
  agent(at, { type: "usage", agent: name, turn, usage: usage(1), total: usage(turn) });
  agent(at, { type: "tool_call", agent: name, id, toolset, tool, input });
  agent(at + (result.took ?? 2), {
    type: "tool_result",
    agent: name,
    id,
    tool,
    isError: result.isError ?? false,
    text: result.text ?? "ok",
    images: result.images ?? 0,
  });
}

interface MockFinding {
  title: string;
  severity: Severity;
  url: string;
  steps: string[];
  expected: string;
  actual: string;
  screenshot?: string;
}

function finding(at: number, name: string, turn: number, id: number, input: MockFinding) {
  call(at, name, turn, "create_finding", input, { took: 1, text: JSON.stringify({ saved: true, finding: { id } }) });
}

function done(at: number, name: string, turns: number, text: string, attempt = 1) {
  agent(at, { type: "text", agent: name, text });
  agent(at, { type: "done", agent: name, reason: "finished", turns, total: usage(turns) });
  queue(at, { type: "job_done", jobId: name, attempt });
}

const shop = "http://localhost:3000";
const open = (path: string) => ({ url: `${shop}${path}` });
const el = (element: string) => ({ element, ref: "e1" });

queue(0, { type: "job_queued", jobId: "planner" });
started(0, "planner");
call(3, "planner", 1, "browser_navigate", open("/"));
call(7, "planner", 2, "browser_click", el("linkki Ostoskori"));
call(11, "planner", 3, "browser_snapshot", {});
call(18, "planner", 4, "save_test_plan", { summary: "Pieni verkkokauppa", areas: [{ id: "haku" }, { id: "kori" }, { id: "kassa" }] });
done(22, "planner", 5, "Testisuunnitelma tallennettu: haku, ostoskori ja kassa.");

for (const area of ["haku", "kori", "kassa"]) queue(22, { type: "job_queued", jobId: `tester-${area}` });

// Two workers, so the checkout tester waits for a free one.
started(23, "tester-haku");
started(23, "tester-kori");
call(26, "tester-haku", 1, "get_test_plan", { areaId: "haku" });
call(27, "tester-kori", 1, "get_test_plan", { areaId: "kori" });
call(30, "tester-haku", 2, "browser_navigate", open("/"));
call(32, "tester-kori", 2, "browser_navigate", open("/products/1"));
call(36, "tester-haku", 3, "browser_type", { ...el("Hae tuotteita"), text: "MUKI" });
call(39, "tester-kori", 3, "browser_click", el("painike Lisää koriin"));
call(44, "tester-haku", 4, "browser_snapshot", {}, { took: 3 });
call(45, "tester-kori", 4, "browser_click", el("linkki Ostoskori"));
call(50, "tester-haku", 5, "browser_take_screenshot", { filename: "haku-isot-kirjaimet.png" }, { images: 1 });
call(52, "tester-kori", 5, "browser_type", { ...el("Määrä"), text: "3" });
call(56, "tester-haku", 6, "list_findings", {});
call(60, "tester-kori", 6, "browser_snapshot", {}, { took: 3 });
finding(61, "tester-haku", 7, 1, {
  title: "Haku ei löydä tuotteita isoilla kirjaimilla",
  severity: "medium",
  url: `${shop}/?q=MUKI`,
  steps: ["Avaa etusivu", "Kirjoita hakukenttään MUKI", "Lähetä haku"],
  expected: "Sama tulos kuin haulla muki.",
  actual: "Yhtään tuotetta ei löydy.",
  screenshot: "haku-isot-kirjaimet.png",
});
call(68, "tester-kori", 7, "browser_take_screenshot", { filename: "kori-summa.png" }, { images: 1 });
call(70, "tester-haku", 8, "browser_click", el("painike Tyhjennä haku"), { isError: true, text: "Elementtiä ei löytynyt" });
finding(74, "tester-kori", 8, 2, {
  title: "Korin loppusumma ei muutu, kun määrää muutetaan",
  severity: "high",
  url: `${shop}/cart`,
  steps: ["Lisää tuote koriin", "Avaa ostoskori", "Vaihda määräksi 3"],
  expected: "Loppusumma on kolme kertaa tuotteen hinta.",
  actual: "Loppusumma näyttää yhden tuotteen hinnan.",
  screenshot: "kori-summa.png",
});
call(76, "tester-haku", 9, "browser_snapshot", {});
done(82, "tester-haku", 10, "Haku testattu. Löysin yhden bugin.");

started(83, "tester-kassa");
call(86, "tester-kassa", 1, "get_test_plan", { areaId: "kassa" });
call(88, "tester-kori", 9, "browser_click", el("painike Poista"));
call(91, "tester-kassa", 2, "browser_navigate", open("/checkout"), { took: 6 });
// The browser crashes, so this call never gets a result.
agent(99, { type: "tool_call", agent: "tester-kassa", id: "toolu_crash", toolset: "browser", tool: "browser_snapshot", input: {} });
call(100, "tester-kori", 10, "browser_snapshot", {});
queue(103, { type: "job_failed", jobId: "tester-kassa", attempt: 1, error: "Selain sulkeutui kesken työkalukutsun.", willRetry: true });
done(108, "tester-kori", 11, "Ostoskori testattu. Löysin yhden bugin.");

started(110, "tester-kassa", 2);
call(113, "tester-kassa", 1, "get_test_plan", { areaId: "kassa" });
call(117, "tester-kassa", 2, "browser_navigate", open("/checkout"));
call(123, "tester-kassa", 3, "browser_type", { ...el("Sähköposti"), text: "testi" });
call(128, "tester-kassa", 4, "browser_click", el("painike Tilaa"));
call(134, "tester-kassa", 5, "browser_take_screenshot", { filename: "kassa-sahkoposti.png" }, { images: 1 });
finding(140, "tester-kassa", 6, 3, {
  title: "Tilaus menee läpi virheellisellä sähköpostilla",
  severity: "critical",
  url: `${shop}/checkout`,
  steps: ["Lisää tuote koriin", "Avaa kassa", "Kirjoita sähköpostiksi testi", "Paina Tilaa"],
  expected: "Lomake huomauttaa virheellisestä osoitteesta.",
  actual: "Tilaus vahvistetaan.",
  screenshot: "kassa-sahkoposti.png",
});
done(147, "tester-kassa", 7, "Kassa testattu. Löysin yhden kriittisen bugin.", 2);

queue(149, { type: "job_queued", jobId: "reporter" });
started(149, "reporter");
call(152, "reporter", 1, "list_findings", {});
call(160, "reporter", 2, "save_report", { summary: "Kolme eri bugia.", bugs: [] });
done(164, "reporter", 3, "Raportti tallennettu: kolme eri bugia, yksi niistä kriittinen.");

export const mockRun: Run = {
  id: "esimerkkiajo",
  url: shop,
  model: "claude-haiku-5-5",
  budgetUsd: 0.5,
  // The agents run in parallel, so their lines are written out of order above.
  events: events.sort((a, b) => a.at - b.at),
};
