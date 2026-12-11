/**
 * Decides which planted bug each finding describes. Either a model judges, or
 * a human fills in the same file by hand (free). The file is saved with the
 * run, so every verdict can be checked, corrected and scored again.
 */
import { usageOf, type CreateMessage } from "@bughound/agents";
import type { Finding } from "@bughound/findings-mcp";
import { z } from "zod";
import type { PlantedBug } from "./bugs.ts";
import type { Verdicts } from "./score.ts";

/** Bump when the judge's prompt changes: scores are only comparable within one version. */
export const JUDGE_VERSION = "v1";

/** Marks a verdict a human still has to give. */
export const UNJUDGED = "?";

const judgmentsSchema = z.object({
  judge: z.string(),
  judgeVersion: z.string(),
  costUsd: z.number(),
  /** What each bug that was on looks like, for the person checking the verdicts. */
  bugs: z.record(z.string(), z.string()),
  judgments: z.array(
    z.object({
      findingId: z.number().int(),
      title: z.string(),
      /** A bug id, null for a false alarm, or "?" while not judged. */
      bug: z.string().nullable(),
      reason: z.string().optional(),
    }),
  ),
});

export type Judgments = z.infer<typeof judgmentsSchema>;

export const parseJudgments = (json: string): Judgments => judgmentsSchema.parse(JSON.parse(json));

const symptoms = (bugs: readonly PlantedBug[]) => Object.fromEntries(bugs.map((b) => [b.id, b.symptom]));

/** An empty file for a human to fill in. */
export function manualJudgments(findings: readonly Finding[], enabled: readonly PlantedBug[]): Judgments {
  return {
    judge: "manual",
    judgeVersion: JUDGE_VERSION,
    costUsd: 0,
    bugs: symptoms(enabled),
    judgments: findings.map((f) => ({ findingId: f.id, title: f.title, bug: UNJUDGED })),
  };
}

/** The verdicts, once every finding of the run has one. */
export function verdictsOf(file: Judgments, findings: readonly Finding[]): Verdicts {
  const verdicts = new Map(file.judgments.map((j) => [j.findingId, j.bug]));
  const open = findings.filter((f) => verdicts.get(f.id) === undefined || verdicts.get(f.id) === UNJUDGED);
  if (open.length) throw new Error(`Not judged yet: findings ${open.map((f) => f.id).join(", ")}.`);
  return verdicts;
}

const system = `You grade the results of automated testing of a web shop.
You get a list of known defects and a list of bug reports written by testers, in any language.
For each report, decide which known defect it describes.

A report matches a defect when what the tester observed is caused by that defect, even if it is worded differently or noticed on another page.
A report that describes something else, however plausible, matches none: use null.
Several reports may match the same defect. A report matches at most one: pick the defect that is its main point.`;

const answerSchema = z.object({
  judgments: z.array(z.object({ findingId: z.number().int(), bug: z.string().nullable(), reason: z.string() })),
});

export interface LlmJudgeOptions {
  model: string;
  createMessage: CreateMessage;
}

export async function llmJudge(
  findings: readonly Finding[],
  enabled: readonly PlantedBug[],
  { model, createMessage }: LlmJudgeOptions,
): Promise<Judgments> {
  const empty: Judgments = { judge: model, judgeVersion: JUDGE_VERSION, costUsd: 0, bugs: symptoms(enabled), judgments: [] };
  if (!findings.length) return empty;
  // Nothing was on, so everything is a false alarm: no need to pay for that.
  if (!enabled.length) {
    return { ...empty, judgments: findings.map((f) => ({ findingId: f.id, title: f.title, bug: null })) };
  }

  const input = {
    defects: enabled.map((b) => ({ id: b.id, symptom: b.symptom, stepsToSeeIt: b.steps })),
    reports: findings.map(({ id, title, url, steps, expected, actual }) => ({ findingId: id, title, url, steps, expected, actual })),
  };
  const response = await createMessage({
    model,
    max_tokens: 16000,
    system,
    messages: [{ role: "user", content: JSON.stringify(input, null, 2) }],
    output_config: {
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            judgments: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  findingId: { type: "integer" },
                  bug: { anyOf: [{ type: "string", enum: enabled.map((b) => b.id) }, { type: "null" }] },
                  reason: { type: "string", description: "One sentence." },
                },
                required: ["findingId", "bug", "reason"],
                additionalProperties: false,
              },
            },
          },
          required: ["judgments"],
          additionalProperties: false,
        },
      },
    },
  });
  if (response.stop_reason !== "end_turn") throw new Error(`The judge did not finish (${response.stop_reason}).`);

  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const byId = new Map(answerSchema.parse(JSON.parse(text)).judgments.map((j) => [j.findingId, j]));

  return {
    ...empty,
    costUsd: usageOf(model, response.usage).costUsd,
    judgments: findings.map((f) => {
      const verdict = byId.get(f.id);
      // A finding the judge skipped stays open for a human instead of becoming a false alarm.
      return verdict
        ? { findingId: f.id, title: f.title, bug: verdict.bug, reason: verdict.reason }
        : { findingId: f.id, title: f.title, bug: UNJUDGED };
    }),
  };
}
