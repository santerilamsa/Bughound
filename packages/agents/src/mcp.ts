import type Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

type ToolResultContent = Exclude<Anthropic.Beta.BetaToolResultBlockParam["content"], string | undefined>;

export interface ToolCallResult {
  content: ToolResultContent;
  isError: boolean;
}

/** One connected MCP server whose tools an agent may call. */
export interface McpToolset {
  name: string;
  tools: Anthropic.Beta.BetaTool[];
  call(tool: string, input: unknown): Promise<ToolCallResult>;
  close(): Promise<void>;
}

const imageTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

/** Connects to an MCP server over any transport and lists its tools in the Claude API format. */
export async function connectToolset(name: string, transport: Transport): Promise<McpToolset> {
  const client = new Client({ name: `bughound-agent-${name}`, version: "0.0.0" });
  await client.connect(transport);
  const { tools } = await client.listTools();

  return {
    name,
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description ?? "",
      input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
    })),
    async call(tool, input) {
      try {
        const result = await client.callTool({ name: tool, arguments: (input ?? {}) as Record<string, unknown> });
        return { content: toClaudeContent(result.content), isError: result.isError === true };
      } catch (error) {
        // A failed call goes back to the model as an error result instead of ending the run.
        return { content: [{ type: "text", text: `Tool call failed: ${(error as Error).message}` }], isError: true };
      }
    },
    close: () => client.close(),
  };
}

/** Starts an MCP server as a child process (stdio) and connects to it. */
export function spawnToolset(
  name: string,
  opts: { command: string; args: string[]; env?: Record<string, string>; cwd?: string },
): Promise<McpToolset> {
  const transport = new StdioClientTransport({
    command: opts.command,
    args: opts.args,
    env: { ...inheritedEnv(), ...opts.env },
    ...(opts.cwd ? { cwd: opts.cwd } : {}),
    stderr: "inherit",
  });
  return connectToolset(name, transport);
}

/** MCP content blocks -> Claude tool_result content (text and images; anything else as JSON text). */
export function toClaudeContent(content: unknown): ToolResultContent {
  if (!Array.isArray(content) || content.length === 0) return [{ type: "text", text: "(no output)" }];
  return content.map((block: { type?: string; text?: string; data?: string; mimeType?: string }) => {
    if (block.type === "text" && typeof block.text === "string") return { type: "text", text: block.text };
    if (block.type === "image" && block.data && block.mimeType && imageTypes.has(block.mimeType)) {
      return {
        type: "image",
        source: {
          type: "base64",
          media_type: block.mimeType as "image/png" | "image/jpeg" | "image/gif" | "image/webp",
          data: block.data,
        },
      };
    }
    return { type: "text", text: JSON.stringify(block) };
  });
}

// StdioClientTransport passes only a few safe variables by default; the browser
// also needs things like the Windows system paths.
function inheritedEnv(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => typeof e[1] === "string"));
}
