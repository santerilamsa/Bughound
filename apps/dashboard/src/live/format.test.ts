import { describe, expect, it } from "vitest";
import { codePreview, describeCall } from "./format";

describe("codePreview", () => {
  it("drops the async (page) wrapper and collapses whitespace", () => {
    expect(codePreview("async (page) => {\n  await page.goBack();\n}")).toBe("await page.goBack();");
  });

  it("drops the () => (...) wrapper of an evaluate function", () => {
    expect(codePreview("() => ({ url: location.href })")).toBe("{ url: location.href }");
  });

  it("cuts long code with an ellipsis", () => {
    const preview = codePreview(`async (page) => { ${"x".repeat(200)} }`, 20);
    expect(preview).toHaveLength(20);
    expect(preview.endsWith("…")).toBe(true);
  });
});

describe("describeCall", () => {
  // Inputs as they appear in evals/results/eval-2026-12-18T06-28-14-201Z/trace.jsonl.
  it("describes browser_run_code_unsafe with a preview of the code", () => {
    const label = describeCall({
      tool: "browser_run_code_unsafe",
      input: { code: "async (page) => { const sb = page.getByRole('spinbutton', { name: 'Määrä' }); await sb.fill(''); }" },
    });
    expect(label).toMatch(/^Ajoi Playwright-koodia: const sb = page\.getByRole/);
    expect(label.endsWith("…")).toBe(true);
  });

  it("describes browser_evaluate with a preview of the function", () => {
    expect(describeCall({ tool: "browser_evaluate", input: { function: "() => location.href" } })).toBe(
      "Ajoi JavaScriptiä sivulla: location.href",
    );
  });

  it("falls back to the bare label when the code is missing", () => {
    expect(describeCall({ tool: "browser_run_code_unsafe", input: {} })).toBe("Ajoi Playwright-koodia");
  });

  it("names the fields of browser_fill_form", () => {
    const field = (name: string) => ({ target: "f1", name, type: "textbox", value: "x" });
    expect(describeCall({ tool: "browser_fill_form", input: { fields: [field("Nimi"), field("Sähköposti")] } })).toBe(
      "Täytti lomakkeen: Nimi, Sähköposti",
    );
    expect(describeCall({ tool: "browser_fill_form", input: { fields: [field("Määrä: Kahvimuki")] } })).toBe(
      "Täytti kentän Määrä: Kahvimuki",
    );
  });

  it("describes the other Playwright tools of the trace", () => {
    expect(describeCall({ tool: "browser_find", input: { text: "Kahvimuki" } })).toBe("Etsi sivulta tekstiä ”Kahvimuki”");
    expect(describeCall({ tool: "browser_network_requests", input: { static: false } })).toBe("Tarkisti sivun verkkopyynnöt");
    expect(describeCall({ tool: "browser_navigate_back", input: {} })).toBe("Palasi edelliselle sivulle");
  });

  it("keeps the generic label for unknown tools", () => {
    expect(describeCall({ tool: "something_new", input: null })).toBe("Käytti työkalua");
  });
});
