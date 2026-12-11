import type Anthropic from "@anthropic-ai/sdk";

/** US dollars per million tokens (cacheWrite is the 5-minute cache write). */
interface Rates {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

interface ModelInfo extends Rates {
  /** Some models charge more per token when the prompt is long. */
  longPrompt?: { aboveTokens: number } & Rates;
  /** Whether the API can retry a refused turn on a fallback model (`fallbacks` parameter). */
  serverFallbacks: boolean;
}

/** Check https://claude.com/pricing when adding models. */
const models: Record<string, ModelInfo> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2, serverFallbacks: true },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1, serverFallbacks: true },
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    longPrompt: { aboveTokens: 100_000, input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 },
    serverFallbacks: false,
  },
};

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costUsd: number;
}

export const emptyUsage = (): Usage => ({ inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, costUsd: 0 });

function modelInfo(model: string): ModelInfo {
  const info = models[model];
  if (!info) throw new Error(`No price for model ${model}; add it to cost.ts.`);
  return info;
}

/**
 * Usage of one response, priced by the model that served it. A turn rescued
 * by a refusal fallback is priced at the main model's rates: an estimate.
 */
export function usageOf(model: string, u: Anthropic.Beta.BetaUsage): Usage {
  const info = modelInfo(model);
  const usage = {
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
  };
  // The whole prompt counts towards the long-prompt limit, cached parts included.
  const promptTokens = usage.inputTokens + usage.cacheWriteTokens + usage.cacheReadTokens;
  const p = info.longPrompt && promptTokens > info.longPrompt.aboveTokens ? info.longPrompt : info;
  const costUsd =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheWriteTokens * p.cacheWrite +
      usage.cacheReadTokens * p.cacheRead) /
    1_000_000;
  return { ...usage, costUsd };
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    costUsd: a.costUsd + b.costUsd,
  };
}

export const hasPrice = (model: string) => model in models;

export const supportsServerFallbacks = (model: string) => modelInfo(model).serverFallbacks;

/**
 * A spending cap shared by all agents of a run. Agents check it before every
 * turn, so a run can go over by at most one turn per agent running at the time.
 */
export interface Budget {
  readonly limitUsd: number;
  spentUsd(): number;
  add(usd: number): void;
  exceeded(): boolean;
}

export function createBudget(limitUsd: number): Budget {
  if (!(limitUsd > 0)) throw new Error("The budget must be more than 0 dollars.");
  let spent = 0;
  return {
    limitUsd,
    spentUsd: () => spent,
    add(usd) {
      spent += usd;
    },
    exceeded: () => spent >= limitUsd,
  };
}
